/**
 * dev-team-chat 工具集：leader 七件套 + 成员汇报工具，实现「用户→leader 分派→
 * 成员汇报→leader 验收→自动派发队首」的闭环。
 *
 * 派单语义（对齐 docs/方案.md 的排队场景）：
 * - devteam_dispatch 总是入队；成员空闲才真正投递（懒创建子会话）。
 * - 成员 devteam_report 后状态变 reported，即视为空闲，可接新单。
 * - devteam_review accepted 后自动把该成员队首任务投递下去（FIFO）。
 *
 * 并发约定：一切 team.json 变更都在 teamLockKey 锁内「重读→变更→写回」，
 * 成员汇报与队长派单互斥，避免丢更新。
 */
import { existsSync, realpathSync, rmSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { createUserMessage } from '@deepseek-ai/dsh-llm';
import { defineTool } from '@deepseek-ai/dsh-tools';
import { withLock as withTeamLock, sanitizeKey } from './storage.js';
import {
    appendChat,
    canonicalStateDir,
    canonicalWorkspaceRoot,
    captainLockKey,
    createTaskRecord,
    createTeamRecord,
    ensureTeamDir,
    listTeamsSync,
    listRegistryWorkspacesSync,
    memberIsBusy,
    memberNextQueuedTask,
    memberQueuedTasks,
    nextTaskId,
    readTeamSync,
    registerWorkspaceInRegistry,
    teamDir,
    teamLockKey,
    teamSnapshot,
    writeTeam,
} from './state.js';
import { resolveRole, listRoleIds } from './roles.js';
import { buildMemberPersona, buildTaskPrompt } from './persona.js';
import {
    DEV_TEAM_SOURCE_KIND,
    canonicalSessionId,
    observedSessionFormatVersion,
    queueMemberPrompt,
    restrictableToolNames,
    startMember,
    startMemberWithLenientFilter,
    steerMemberPrompt,
    supportsContinuableMembers,
} from './compat.js';
import {
    LEADER_TOOL_NAMES,
    MEMBER_LABEL_PREFIX,
    MEMBER_TOOL_NAMES,
    memberToolFilter,
} from './member-runtime.js';

// 工具名单与成员过滤规则定义在 member-runtime.js（成员装配钩子也要实时取用，避免循环依赖）；
// 这里原样再导出，保持 tools.js 的对外 API 不变。
export { LEADER_TOOL_NAMES, MEMBER_TOOL_NAMES, memberToolFilter };

/** spawn 宽松重试允许放弃的 deny 名（本插件的 deny 全部是内置项：leader 工具 + subagent）。 */
function relaxableDeny() {
    return [...memberToolFilter().deny];
}

const NEVER_ABORT = AbortSignal.any([]);

/** 队长解析后的钩子（registerTeamTools 装配为写锁自愈检查；见 ensureCaptainWriteLock）。 */
let afterCaptainResolved;
/**
 * 队长写锁释放钩子（registerTeamTools 装配；deleteTeamFromPanel 删除团队后调用）。
 * 语义与 devteam_dissolve 一致：该队长名下已无其他活跃且 writeLock=true 的团队时才释放写锁。
 */
let captainWriteLockReleaser;

function requireCaptain(exec, toolName) {
    if (exec?.agent === undefined)
        throw new Error(`${toolName} 只能在会话内调用（需要 leader 会话上下文）`);
    afterCaptainResolved?.(exec.agent);
    return exec.agent;
}

function workspaceOf(agent) {
    return agent?.session?.header?.cwd ?? process.cwd();
}

const outputText = (args, value) => [{ type: 'text', text: value.report }];
const OUTPUT_SCHEMA = {
    type: 'object',
    additionalProperties: false,
    properties: { report: { type: 'string' } },
};

/**
 * 把返回值收敛为严格 JSON-safe 的纯数据：递归丢弃值为 undefined 的对象属性
 * （与 JSON.stringify 的落盘结果一致），非有限数字归一为 null，数组逐项清洗。
 * 用途：DSH 对工具输出做 lossless JSON 校验（JSON.parse(JSON.stringify(x)) 与原值深等），
 * 任何 undefined 属性都会让工具调用被判失败；面板/工具返回值统一经它清洗后再交给宿主。
 */
function toStrictJson(value) {
    if (value === null || typeof value !== 'object') {
        if (typeof value === 'number')
            return Number.isFinite(value) ? (Object.is(value, -0) ? 0 : value) : null;
        if (typeof value === 'string' || typeof value === 'boolean')
            return value;
        return null;
    }
    if (Array.isArray(value))
        return value.map(item => toStrictJson(item));
    const out = {};
    for (const [key, item] of Object.entries(value)) {
        if (item === undefined || typeof item === 'function' || typeof item === 'symbol')
            continue;
        out[key] = toStrictJson(item);
    }
    return out;
}

/**
 * 工具回执只保留 OUTPUT_SCHEMA 唯一声明的 { report: string }。
 * 面板函数的附加字段（member/task/delivered/cancelledTasks…）只供面板 HTTP 路由使用，
 * 不放进工具输出——DSH 按 output.schema（additionalProperties:false）与 lossless JSON 校验回执。
 */
function toolReceipt(result) {
    return { report: String(result?.report ?? '') };
}

/** 把任务书/指令文本投递给成员子会话；steer 失败自动退回 FIFO 队列投递。
 *  parentAgent 是成员子会话在树上的父：普通成员=队长会话，fork 拉入成员=源会话。 */
async function deliverToMember(ctx, parentAgent, childId, text, mode = 'queue') {
    const content = [{ type: 'text', text }];
    if (mode === 'steer') {
        const live = ctx.agents.get(childId);
        try {
            await steerMemberPrompt(ctx.subagents, parentAgent, childId, content, NEVER_ABORT, live);
            return 'steer';
        }
        catch {
            // 落回排队投递，保证指令不丢。
        }
    }
    await queueMemberPrompt(ctx.subagents, parentAgent, childId, content, NEVER_ABORT);
    return 'queue';
}

/**
 * 解析成员的投递父会话：fork 拉入成员用它的源会话（treeParent），
 * 普通成员用队长会话。源会话被用户关掉时给出明确报错而不是模糊失败。
 */
function deliveryParentFor(ctx, captain, member) {
    if (member.source !== 'fork' || member.treeParent === undefined)
        return captain;
    const parent = ctx.agents.get(member.treeParent);
    if (parent === undefined)
        throw new Error(`拉入成员「${member.name}」的源会话 ${member.treeParent} 已不在本宿主进程（被关闭或重启前创建），无法投递；可先 devteam_fire 再重新拉人`);
    return parent;
}

/**
 * 群聊面板发言路由（web /send 路由使用）：
 * - 普通消息 → 记入群聊流并 steer 队长（leader 接单处理）；
 * - `@成员名 ...` → 直投该成员（不经过 leader）；成员无会话时只记账不投递。
 * 返回 { ok, routed, member?, delivered, note? }。
 * F-23：校验、落盘与投递全部放在同一把团队锁内执行——锁内重读团队，团队已被并发删除
 * 时抛 404，已解散时抛 409，绝不向已删团队 steer 或返回 ok:true。
 */
export async function sendPanelMessage(ctx, config, { workspace, team, teamId, text, captainAgent }) {
    const stateDir = config.stateDir;
    const id = typeof teamId === 'string' && teamId !== '' ? teamId : team?.id;
    return withTeamMutation(workspace, stateDir, id, async () => {
        const fresh = readTeamSync(workspace, stateDir, id);
        if (fresh === undefined)
            throw new PanelError(404, `团队不存在：${id}`);
        // F-3：已解散团队转为只读存档，不能再发言。
        if (fresh.dissolvedAt !== undefined)
            throw new PanelError(409, `团队「${fresh.name}」已解散，不能发言`);
        const mention = /^@([^\s@]+)/.exec(text);
        const member = mention === null
            ? undefined
            : fresh.members.find(entry => entry.name === mention[1] && entry.status !== 'removed');
        fresh.updatedAt = new Date().toISOString();
        await writeTeam(workspace, stateDir, fresh);
        const captain = captainAgent ?? resolveCaptainAgent(ctx, fresh);
        if (member === undefined) {
            await appendChat(workspace, stateDir, id, { from: 'user', kind: 'user', content: text });
            const delivered = captain !== undefined
                ? steerLeader(captain, [
                    `[dev-team-chat] 用户在群聊面板发来消息：`,
                    text,
                    ``,
                    `（请按 leader 协议处理；需要让用户看到回复，先用 devteam_say 发进群聊。）`,
                ].join('\n'))
                : false;
            return {
                ok: true,
                routed: 'leader',
                delivered,
                note: delivered ? undefined : '队长会话不在线，消息已记入群聊流；打开队长会话后可见。',
            };
        }
        await appendChat(workspace, stateDir, id, { from: 'user', to: member.name, kind: 'direct', content: text });
        let delivered = false;
        let note;
        if (member.id !== undefined) {
            const mode = await deliverToMemberAny(ctx, captain, member, [
                `[dev-team-chat] 用户在群聊面板 @你：`,
                text,
                ``,
                `（完成、受阻或需要决策都用 devteam_report 汇报。）`,
            ].join('\n'), true);
            delivered = mode === 'steer';
            if (mode.startsWith('offline'))
                note = `${mode.slice('offline:'.length)}，消息已记入群聊流。`;
            else if (mode !== 'steer')
                note = `${member.name} 当前不在线，消息已排队投递并记入群聊流。`;
        }
        else {
            note = `${member.name} 还没有会话（未被派过任务），消息已记入群聊流，等派单后可见。`;
        }
        return { ok: true, routed: 'member', member: member.name, delivered, note };
    });
}

/** 会话本体成员的入群欢迎语（直接 steer 到其会话）。 */
function buildJoinWelcome(team, member) {
    return [
        `[dev-team 入群] 你已被拉入群聊开发团队「${team.name}」担任 ${member.roleTitle}。`,
        '你是以会话本体身份入团：不用切走，可以继续处理手头的事，同时把团队任务排进你的工作。',
        '团队任务以 [dev-team 任务书] 开头的消息下发；收到后按任务书执行，',
        '完成、受阻或需要决策都用 devteam_report 汇报（字段映射见你的角色说明）。',
        '团队任务之外的工作照常进行，两者不冲突。',
    ].join('\n');
}

/** 把文本直接 steer 到一个活会话（队长/会话本体成员通用）。 */
function steerLiveSession(ctx, live, text) {
    return steerLeader(live, text);
}

/**
 * 会话本体成员投递：直接 steer 到它自己的会话（没有树父、没有子会话）。
 * 会话不在线时抛错，由调用方决定任务是否保持排队。
 */
async function deliverToSessionMember(ctx, member, text) {
    const liveId = canonicalSessionId(ctx, member.id);
    const live = liveId !== undefined ? ctx.agents.get(liveId) : undefined;
    if (live === undefined)
        throw new Error(`成员「${member.name}」的会话当前不在线（已关闭或重启前创建）`);
    if (!steerLiveSession(ctx, live, text))
        throw new Error(`成员「${member.name}」的会话投递失败（可能正忙）`);
    member.id = liveId;
    return 'steer';
}

/**
 * 会话本体入团（新语义，替代 fork 复制拉人）：目标会话不做任何复制，
 * 直接登记为团队成员并立即投递入群欢迎语。它继续自己的工作，同时可接团队任务书。
 */
export async function joinSessionIntoTeam(ctx, team, member, sourceAgent) {
    const liveId = canonicalSessionId(ctx, sourceAgent.id);
    const live = liveId !== undefined ? ctx.agents.get(liveId) : undefined;
    if (live === undefined)
        throw new Error('目标会话不在线（只能拉当前打开/存活的会话进群）');
    member.id = liveId;
    if (!steerLiveSession(ctx, live, buildJoinWelcome(team, member)))
        throw new Error(`已把 ${member.name} 记入团队，但入群消息投递失败（会话正忙）；可稍后用 devteam_ask 重发`);
    return liveId;
}

/**
 * 归一「拉人」入团方式：省略/空白 → join（挪用会话本体，默认）；
 * 'fork' → 复制进来；'join' → 挪用会话本体；其他值抛错（HTTP 路由转 400）。
 */
export function normalizePullMode(raw) {
    if (raw === undefined || raw === null)
        return 'join';
    const value = String(raw).trim().toLowerCase();
    if (value === '' || value === 'join')
        return 'join';
    if (value === 'fork')
        return 'fork';
    throw new Error(`mode 只能是 join（挪用会话本体）或 fork（复制进来）；收到：${String(raw)}`);
}

/** fork 复制入团成员的入群说明（作为副本子会话的首个 prompt 随启动下发）。 */
function buildForkWelcome(team, member, sourceId) {
    return [
        `[dev-team 入群] 你是从会话 ${shortSessionId(sourceId)} 复制（fork）出的团队成员「${member.name}」，在群聊开发团队「${team.name}」担任 ${member.roleTitle}。`,
        '你继承了源会话到分叉点为止的历史；之后与源会话各自独立，源会话继续原来的工作、不受影响。',
        '团队任务以 [dev-team 任务书] 开头的消息下发；收到后按任务书执行，',
        '完成、受阻或需要决策都用 devteam_report 汇报（字段映射见你的角色说明）。',
    ].join('\n');
}

/**
 * fork 复制入团：以源会话为树父，用宿主 fork provider 创建 continuable 子会话副本，
 * 副本继承源会话到分叉点为止的历史并立即收到入群说明；原会话不受影响、继续独立工作。
 * fork provider 缺失/不可用时抛出明确错误（调用方据此报 409/工具错误，不落成员记录）。
 */
export async function forkSessionIntoTeam(ctx, team, member, sourceAgent, config, runtime) {
    const liveId = canonicalSessionId(ctx, sourceAgent.id);
    const forkProviderId = config?.forkProvider ?? 'fork';
    const provider = ctx.subagents?.getProvider?.(forkProviderId);
    if (provider === undefined)
        throw new Error(`当前宿主没有注册 fork 子会话 provider "${forkProviderId}"，无法复制会话入团；可改用 mode=join（挪用会话本体）`);
    if (!supportsContinuableMembers(provider))
        throw new Error(`fork 子会话 provider "${forkProviderId}" 不支持 continuable 成员，无法复制会话入团；可改用 mode=join（挪用会话本体）`);
    const childId = await spawnMember(ctx, sourceAgent, team, member, config, runtime, buildForkWelcome(team, member, liveId), { providerId: forkProviderId });
    if (typeof childId !== 'string' || childId === '')
        throw new Error('fork 子会话没有返回会话 id，复制入团失败；可改用 mode=join（挪用会话本体）');
    member.id = childId;
    return childId;
}

/**
 * 统一投递入口：按成员来源分流——
 * - session（会话本体）：直接 steer 其会话；
 * - fork/spawn（子会话成员）：走 deliverToMember（树父投递）。
 * 返回 'steer' | 'queue' | 'offline:<原因>'。
 */
async function deliverToMemberAny(ctx, captain, member, text, preferSteer = true) {
    if (member.source === 'session') {
        try {
            return await deliverToSessionMember(ctx, member, text);
        }
        catch (error) {
            return `offline:${error?.message ?? error}`;
        }
    }
    // 队长会话可能不在线（面板直接操作时）：此时无法投递子会话，返回 offline 说明而不是抛错。
    let parent;
    try {
        parent = deliveryParentFor(ctx, captain, member);
    }
    catch (error) {
        return `offline:${error?.message ?? error}`;
    }
    if (parent === undefined)
        return `offline:队长会话当前不在线，无法向成员「${member.name}」的子会话投递`;
    try {
        return await deliverToMember(ctx, parent, member.id, text, preferSteer ? 'steer' : 'queue');
    }
    catch (error) {
        return `offline:${error?.message ?? error}`;
    }
}

/** 把成员汇报投递到 leader 当前/下一步（steer）。 */
function steerLeader(captain, text) {
    try {
        captain.steer(createUserMessage({
            content: [{ type: 'text', text }],
            source: observedSessionFormatVersion(captain) >= 3
                ? { kind: DEV_TEAM_SOURCE_KIND }
                : { kind: 'plugin', plugin: '@dunkplus/dsh-dev-team-chat' },
        }));
        return true;
    }
    catch {
        return false;
    }
}

/** 把 listProviders 的返回值归一成 provider id 字符串数组（兼容数组/对象/Map/单条记录）。 */
function normalizeProviderIds(raw) {
    if (raw === undefined || raw === null)
        return [];
    let items = raw;
    if (typeof raw === 'string')
        items = [raw];
    else if (raw instanceof Map)
        items = [...raw.values()];
    else if (typeof raw === 'object' && !Array.isArray(raw)) {
        if (Array.isArray(raw.providers))
            items = raw.providers;
        else if (typeof raw.id === 'string')
            items = [raw];
        else
            items = Object.entries(raw).map(([key, value]) => (value !== null && typeof value === 'object'
                ? { ...value, id: value.id ?? key }
                : key));
    }
    if (!Array.isArray(items))
        return [];
    const ids = [];
    for (const item of items) {
        const id = typeof item === 'string'
            ? item
            : String(item?.id ?? item?.provider ?? item?.providerId ?? item?.name ?? '').trim();
        if (id !== '' && !ids.includes(id))
            ids.push(id);
    }
    return ids;
}

/** 判断 listModels 返回的一项是否就是目标模型（兼容字符串/对象与 model 字段别名）。 */
function modelMatches(item, target) {
    if (typeof item === 'string')
        return item === target;
    if (item === null || typeof item !== 'object')
        return false;
    return [item.id, item.model, item.modelId, item.value].some(value => String(value ?? '') === target);
}

/**
 * 由模型 id 反查供应商：遍历 ctx.llm.listProviders()，对每个供应商调 listModels 找包含该 model 的 provider。
 * 兼容宿主 listProviders 返回数组/对象、listModels 同步/异步；任何异常都按「查不到」处理，返回 undefined。
 */
export async function inferProviderForModel(ctx, model) {
    const target = String(model ?? '').trim();
    const llm = ctx?.llm;
    if (target === '' || llm === undefined || typeof llm.listModels !== 'function')
        return undefined;
    let providersRaw;
    try {
        providersRaw = await llm.listProviders?.();
    }
    catch {
        return undefined;
    }
    for (const providerId of normalizeProviderIds(providersRaw)) {
        let models;
        try {
            models = await llm.listModels(providerId);
        }
        catch {
            continue;
        }
        if (Array.isArray(models) && models.some(item => modelMatches(item, target)))
            return providerId;
    }
    return undefined;
}

/**
 * 由队长会话路由 + 成员显式配置解析成员模型路由（显式 > 队长路由）。
 * member.model 已显式指定但 member.provider 为空时：先经 ctx.llm 反查包含该 model 的 provider，
 * 反查不到再回退继承队长的 provider，避免跨供应商找不到模型。
 */
export async function resolveMemberSelection(captain, member, ctx) {
    // 0.3 宿主的会话模型路由挂在 agent.model.current()（返回 {provider, model, ...}）；
    // 旧写法 captain.provider/captain.model 在新宿主上分别是 undefined 与对象。
    const current = captain?.model?.current?.();
    const explicitModel = String(member?.model ?? '').trim();
    let provider = String(member?.provider ?? '').trim();
    if (provider === '' && explicitModel !== '') {
        const inferred = await inferProviderForModel(ctx, explicitModel);
        if (inferred !== undefined && inferred !== '')
            provider = inferred;
    }
    if (provider === '')
        provider = String(current?.provider ?? '').trim();
    const model = explicitModel !== '' ? explicitModel : String(current?.model ?? '').trim();
    if (provider === '' || model === '')
        throw new Error(`无法确定成员「${member?.name ?? '?'}」的模型路由（provider="${provider}" model="${model}"）`);
    return {
        provider,
        model,
        ...(member?.reasoningEffort !== undefined && member.reasoningEffort !== ''
            ? { reasoningEffort: member.reasoningEffort }
            : {}),
    };
}

/** 组装成员记录（含一次性固化的 persona + toolFilter，冷恢复靠它复原）。
 *  entry.source==='fork' 时按 fork 拉入建档：记 forkedFrom，treeParent=源会话。 */
export function buildMemberRecord(team, entry) {
    const name = String(entry?.name ?? '').trim();
    if (name === '')
        throw new Error('成员名不能为空');
    const roleRequest = String(entry?.role ?? '').trim();
    if (roleRequest === '')
        throw new Error(`成员「${name}」的角色不能为空`);
    const role = resolveRole(roleRequest);
    const model = entry?.model === undefined || String(entry.model).trim() === ''
        ? undefined
        : String(entry.model).trim();
    const reasoningEffort = entry?.reasoningEffort === undefined || String(entry.reasoningEffort).trim() === ''
        ? undefined
        : String(entry.reasoningEffort).trim();
    // provider 可选：非空字符串才写入（空串/空白/null 一律 undefined，交给路由解析回退）。
    const provider = entry?.provider === undefined || entry?.provider === null || String(entry.provider).trim() === ''
        ? undefined
        : String(entry.provider).trim();
    const isFork = entry?.source === 'fork' && String(entry?.forkedFrom ?? '').trim() !== '';
    const isSession = entry?.source === 'session' && String(entry?.sessionId ?? '').trim() !== '';
    const forkedFrom = isFork ? String(entry.forkedFrom).trim() : undefined;
    const member = {
        id: undefined,
        name,
        role: role.id === 'generic' ? roleRequest : role.id,
        roleTitle: role.title,
        provider,
        model,
        reasoningEffort,
        status: 'active',
        source: isSession ? 'session' : isFork ? 'fork' : 'spawn',
        sessionId: isSession ? String(entry.sessionId).trim() : undefined,
        forkedFrom,
        forkedAt: isFork ? Date.now() : undefined,
        treeParent: forkedFrom,
        createdAt: Date.now(),
        removedAt: undefined,
        fireReason: undefined,
        lastError: undefined,
        runtimeSetup: undefined,
    };
    member.runtimeSetup = {
        persona: buildMemberPersona({ teamName: team.name, member, role }),
        toolFilter: memberToolFilter(),
    };
    return member;
}

/**
 * 把某成员的队首任务真正投递下去（spawn 或 FIFO 投递），并把任务置为 active。
 * 调用方持有 teamLockKey 锁；spawn 失败时任务保持 queued 并抛错。
 */
async function dispatchQueuedTask(ctx, captain, team, member, task, config, runtime) {
    const prompt = buildTaskPrompt(task);
    if (member.source === 'session') {
        // 会话本体成员：没有子会话，直接 steer 其会话；失败抛错由调用方兜底。
        await deliverToSessionMember(ctx, member, prompt);
        task.status = 'active';
        task.dispatchedAt = Date.now();
        return;
    }
    const parentAgent = deliveryParentFor(ctx, captain, member);
    if (parentAgent === undefined) {
        // 面板直接操作时队长会话可能不在线：create 子会话需要父会话，给出清晰提示并让任务保持排队。
        throw new Error(`队长会话当前不在线，无法创建/投递成员「${member.name}」的子会话；任务保持排队（打开队长会话后再触发派发即可）`);
    }
    let childId = member.id;
    if (childId === undefined) {
        childId = await spawnMember(ctx, parentAgent, team, member, config, runtime, prompt);
    }
    else {
        try {
            await deliverToMember(ctx, parentAgent, childId, prompt, 'queue');
        }
        catch (error) {
            // 子会话已不可恢复（重装/换机后）：重新创建一个并重投一次。
            ctx.logger?.warn?.(`dev-team-chat: 成员「${member.name}」子会话投递失败，尝试重建: ${String(error)}`);
            childId = await spawnMember(ctx, parentAgent, team, member, config, runtime, prompt);
        }
    }
    member.id = childId;
    member.lastError = undefined;
    task.status = 'active';
    task.dispatchedAt = Date.now();
}

/**
 * 创建成员子会话（首个 prompt 随启动一起下发）。
 * parentAgent：普通成员=队长；fork 拉入成员=源会话（继承其已完成步）。
 * options.providerId：默认 config.memberProvider ?? 'spawn'；拉人传 'fork'。
 */
async function spawnMember(ctx, parentAgent, team, member, config, runtime, initialPrompt, { providerId } = {}) {
    const resolvedProviderId = providerId ?? config.memberProvider ?? 'spawn';
    const provider = ctx.subagents.getProvider(resolvedProviderId);
    if (provider === undefined)
        throw new Error(`找不到子会话 provider "${resolvedProviderId}"，无法创建成员子会话`);
    if (!supportsContinuableMembers(provider))
        throw new Error(`子会话 provider "${resolvedProviderId}" 不支持 continuable 成员`);
    const label = `${MEMBER_LABEL_PREFIX}${team.id}:${member.name}`;
    // fork 成员不显式给路由时读源会话的路由（继承=KV 友好），显式配置才覆盖。
    const selection = await resolveMemberSelection(parentAgent, member, ctx);
    const setup = member.runtimeSetup
        ?? (member.runtimeSetup = { persona: buildMemberPersona({
            teamName: team.name,
            member,
            role: resolveRole(member.role),
        }), toolFilter: memberToolFilter() });
    // 过滤规则实时取（同 member-runtime 装配钩子），并顺手刷新快照，避免 team.json 继续携带过期 deny。
    const requestedFilter = memberToolFilter();
    setup.toolFilter = requestedFilter;
    const knownTools = restrictableToolNames(parentAgent);
    const start = await startMemberWithLenientFilter(
        async toolFilter => runtime.withPending(parentAgent.id, label, selection, () => startMember(ctx.subagents, {
            // 宿主 startActivation 的 spec.provider 要 provider 名（字符串）；传 provider 对象会报
            // no subagent provider registered for "[object Object]"。
            provider: resolvedProviderId,
            label,
            request: {
                prompt: [{ type: 'text', text: initialPrompt }],
                parent: parentAgent,
                persona: setup.persona,
                toolFilter,
                agentOptions: {
                    provider: selection.provider,
                    model: selection.model,
                    ...(selection.reasoningEffort !== undefined
                        ? { reasoningEffort: selection.reasoningEffort }
                        : {}),
                },
            },
            signal: NEVER_ABORT,
        }),
        // 第 5 参 setup 必须传：0.3 宿主没有 registerContinuableSetup，装配走
        // agent/created（在 startMember 期间同步触发），钩子从这里取人设与工具过滤。
        setup),
        knownTools === undefined
            ? requestedFilter
            : { ...requestedFilter, deny: requestedFilter.deny.filter(name => knownTools.has(name) || !relaxableDeny().includes(name)) },
        relaxableDeny(),
    );
    return start.childId;
}

function activeMembersOf(team) {
    return team.members.filter(member => member.status !== 'removed');
}

/** 任务一行摘要（状态/汇报与列表展示）。 */
function taskLine(task) {
    const statusLabel = {
        queued: '排队中',
        active: '进行中',
        reported: '已汇报待验收',
        done: '已完成',
        cancelled: '已取消',
    }[task.status] ?? task.status;
    return `- ${task.id} [${statusLabel}] ${task.subject} → ${task.assignee}`;
}

/** 会话 id 的短显示（报表里用）。 */
function shortSessionId(id) {
    const text = String(id ?? '');
    return text.length <= 8 ? text : `${text.slice(0, 8)}…`;
}

/**
 * 按成员找团队（devteam_report 用）：成员会话续命后 agent.id 变新，
 * 存量 entry.id 与当前 id 都经 canonicalSessionId 归一后再比对；
 * 先扫当前工作区，再兜底扫全局登记的其他工作区（跨目录拉人仍能归队）。
 */
function findTeamForMember(ctx, workspace, stateDir, memberAgent) {
    const liveId = canonicalSessionId(ctx, memberAgent.id);
    const roots = [workspace, ...listRegistryWorkspacesSync().filter(entry => entry !== workspace)];
    for (const root of roots) {
        for (const team of listTeamsSync(root, stateDir)) {
            const entry = team.members.find(m => m.status !== 'removed'
                && (m.id === liveId || canonicalSessionId(ctx, m.id) === liveId));
            if (entry !== undefined)
                return { team, member: entry, workspaceRoot: root };
        }
    }
    return undefined;
}

// ============================================================================
// 面板操作（供 lib/index.js 的 Web 路由与上面的 leader 工具共用）
// 复用同一套团队锁（withTeamMutation）、状态机与群聊流（appendChat），不重复造轮子。
// 面板操作允许队长会话不在线：入队、验收、撤单、雇人、退休照常完成；
// 需要创建/投递子会话而队长不在线时，在 report / deliveryNote 里给出清晰提示。
// ============================================================================

/** 面板操作错误：携带 HTTP 状态码（400 缺参 / 404 不存在 / 409 状态冲突）。 */
export class PanelError extends Error {
    constructor(status, message) {
        super(message);
        this.name = 'PanelError';
        this.status = status;
    }
}

/** 写锁挂载结果文案（F-12：未真正挂载成功前不宣称「已生效」）。 */
function writeLockNotice(locked) {
    return locked === true
        ? 'leader 写工具硬约束已生效（edit/write/apply_patch 禁用）；解除唯一途径是解散团队（devteam_dissolve）。'
        : 'leader 写工具硬约束暂未生效（宿主工具集未就绪，后台自动重试并在后续工具调用时自愈）；在此之前仍请按 leader 协议只统筹、不亲自改文件。';
}

/** 解析团队当前在线的队长会话（不在线返回 undefined，不抛错）。 */
function resolveCaptainAgent(ctx, team) {
    const stored = team?.captainSessionId;
    if (typeof stored !== 'string' || stored === '')
        return undefined;
    return ctx?.agents?.get?.(canonicalSessionId(ctx, stored)) ?? ctx?.agents?.get?.(stored);
}

/** 锁内读取团队：不存在抛 404，已解散抛 409。 */
function requireTeamForPanel(workspace, stateDir, teamId, actionLabel) {
    const team = readTeamSync(workspace, stateDir, teamId);
    if (team === undefined)
        throw new PanelError(404, `团队不存在：${teamId}`);
    if (team.dissolvedAt !== undefined)
        throw new PanelError(409, `团队「${team.name}」已解散，不能${actionLabel}`);
    return team;
}

/** 必需文本入参：为空抛 400。 */
function requiredText(value, message) {
    const text = String(value ?? '').trim();
    if (text === '')
        throw new PanelError(400, message);
    return text;
}

/** 可选文本入参：undefined/null 返回 undefined，其余 trim 成字符串。 */
function optionalText(value) {
    if (value === undefined || value === null)
        return undefined;
    return String(value).trim();
}

/**
 * 中断成员子会话（尽力而为）：有在线队长用 ancestor 权威，失败或无队长时回退 user 权威；
 * 会话本体成员不中断（那是用户自己的会话）。返回是否中断成功。
 */
function tryInterruptMember(ctx, captain, member) {
    if (member?.id === undefined || member.source === 'session')
        return false;
    if (typeof ctx?.subagents?.interrupt !== 'function')
        return false;
    // F-20：会话续命后 member.id 可能是旧 id（subagents.interrupt 用旧 id 会静默 no-op），
    // 先经 canonicalSessionId 归一到当前活会话 id；旧 id 仅在归一 id 抛错时兜底再试。
    const liveId = canonicalSessionId(ctx, member.id);
    const targets = liveId === member.id ? [member.id] : [liveId, member.id];
    const attempts = captain !== undefined ? [{ kind: 'ancestor', agent: captain }, { kind: 'user' }] : [{ kind: 'user' }];
    for (const targetId of targets) {
        for (const authority of attempts) {
            try {
                ctx.subagents.interrupt(targetId, authority);
                return true;
            }
            catch (error) {
                ctx?.logger?.warn?.(`dev-team-chat: 中断成员「${member.name}」失败（${authority.kind}）: ${String(error)}`);
            }
        }
    }
    return false;
}

/**
 * 面板派单：与 devteam_dispatch 工具同一套逻辑（总是入队；成员空闲才真正投递）。
 * captain 仅 leader 工具路径传入（保持原行为）；面板路径不传，自动查找在线队长。
 * 返回 { report, task, delivered, deliveryNote }；投递失败不抛错，report 写明原因（任务保持排队）。
 */
export async function dispatchTaskFromPanel(ctx, config, runtime, {
    workspace,
    teamId,
    member: memberName,
    subject,
    brief,
    upstreamSummary,
    captain,
}) {
    const stateDir = config.stateDir;
    const name = requiredText(memberName, '缺少成员名（member）');
    const taskSubject = requiredText(subject, '任务标题（subject）不能为空');
    // 成员看不到项目上下文，brief 就是它的全部背景——必须非空。
    const taskBrief = requiredText(brief, '任务书正文（brief）不能为空——成员没有项目上下文，brief 就是它的全部背景');
    const result = await withTeamMutation(workspace, stateDir, teamId, async () => {
        const team = requireTeamForPanel(workspace, stateDir, teamId, '派单');
        const member = team.members.find(entry => entry.name === name && entry.status !== 'removed');
        if (member === undefined)
            throw new PanelError(404, `成员不存在或已移除：${name}（在队成员：${activeMembersOf(team).map(item => item.name).join('、') || '无'}）`);
        const task = createTaskRecord({
            id: nextTaskId(team),
            subject: taskSubject,
            brief: taskBrief,
            assignee: member.name,
            upstreamSummary: upstreamSummary === undefined || upstreamSummary === null ? '' : String(upstreamSummary).trim(),
        });
        team.tasks.push(task);
        const busy = memberIsBusy(team, member.name);
        const captainAgent = captain ?? resolveCaptainAgent(ctx, team);
        let delivered = false;
        let deliveryNote;
        if (!busy) {
            try {
                await dispatchQueuedTask(ctx, captainAgent, team, member, task, config, runtime);
                delivered = true;
            }
            catch (error) {
                // 派发失败（队长会话不在线/会话本体不在线/子会话重建失败）：任务保持排队，不丢单。
                deliveryNote = String(error?.message ?? error);
            }
        }
        await writeTeam(workspace, stateDir, team);
        await appendChat(workspace, stateDir, team.id, {
            from: 'leader',
            to: member.name,
            kind: 'assignment',
            content: `【${task.id}】${taskSubject}${delivered ? '（已派发）' : busy ? '（已排队）' : `（投递失败，保持排队：${deliveryNote}）`}`,
            taskId: task.id,
        });
        if (delivered)
            return { report: `任务 ${task.id} 已派给 ${member.name}（进行中）。完成时它会 devteam_report，汇报后验收即可。`, task, delivered, deliveryNote };
        if (busy) {
            const queueDepth = memberQueuedTasks(team, member.name).length;
            return { report: `任务 ${task.id} 已排入 ${member.name} 的队列（第 ${queueDepth} 个）。它完成当前任务且验收通过后，队首任务会自动派发。`, task, delivered, deliveryNote };
        }
        return { report: `任务 ${task.id} 已入队但首次投递失败：${deliveryNote}。任务保持排队，可稍后重试派发或在验收后自动派发。`, task, delivered, deliveryNote };
    });
    return toStrictJson(result);
}

/**
 * 面板验收：与 devteam_review 工具同一套状态机。
 * verdict=accepted：任务 done，并自动派发该成员队首排队任务；
 * verdict=revision：revisionCount+1、任务回到 active、返工指令投递给成员。
 * 返回 { report, task }；任务已 done/cancelled 或非 reported 状态抛 409。
 */
export async function reviewTaskFromPanel(ctx, config, runtime, {
    workspace,
    teamId,
    taskId,
    verdict,
    note,
    captain,
}) {
    const stateDir = config.stateDir;
    const id = requiredText(taskId, '缺少任务编号（taskId）');
    const decision = String(verdict ?? '').trim().toLowerCase();
    if (decision !== 'accepted' && decision !== 'revision')
        throw new PanelError(400, 'verdict 只能是 "accepted"（通过）或 "revision"（打回）');
    const result = await withTeamMutation(workspace, stateDir, teamId, async () => {
        const team = requireTeamForPanel(workspace, stateDir, teamId, '验收');
        const task = team.tasks.find(entry => entry.id === id);
        if (task === undefined)
            throw new PanelError(404, `任务不存在：${id}`);
        if (task.status !== 'reported')
            throw new PanelError(409, `任务 ${id} 状态是 ${task.status}，只有 reported（已汇报）的任务能验收`);
        const member = team.members.find(entry => entry.name === task.assignee);
        const captainAgent = captain ?? resolveCaptainAgent(ctx, team);
        const context = { workspace, stateDir, team, task, member, captainAgent, note };
        if (decision === 'accepted')
            return acceptReviewedTask(ctx, config, runtime, context);
        return reviseReviewedTask(ctx, config, runtime, context);
    });
    return toStrictJson(result);
}

/** 验收通过分支：完结任务 + 自动派发队首。调用方持有团队锁。 */
async function acceptReviewedTask(ctx, config, runtime, { workspace, stateDir, team, task, member, captainAgent, note }) {
    task.status = 'done';
    task.closedAt = Date.now();
    task.reviewNote = note === undefined || note === null ? '' : String(note);
    await writeTeam(workspace, stateDir, team);
    await appendChat(workspace, stateDir, team.id, {
        from: 'leader',
        kind: 'review',
        content: `验收通过 ${task.id}「${task.subject}」${task.reviewNote !== '' ? `：${task.reviewNote}` : ''}`,
        taskId: task.id,
    });
    const next = member !== undefined && member.status !== 'removed'
        ? memberNextQueuedTask(team, member.name)
        : undefined;
    if (next === undefined) {
        const idleNote = member === undefined || member.status === 'removed' ? '' : `${member.name} 已空闲，可接新单。`;
        return { report: `${task.id} 验收通过，已完结。${idleNote}`, task };
    }
    try {
        await dispatchQueuedTask(ctx, captainAgent, team, member, next, config, runtime);
        await writeTeam(workspace, stateDir, team);
    }
    catch (error) {
        // 任务本身已完成；队首自动派发失败时保持排队，并在 report 里明确告知。
        const reason = String(error?.message ?? error);
        return { report: `${task.id} 验收通过；但 ${member.name} 的队首任务 ${next.id}「${next.subject}」自动派发失败：${reason}。该任务保持排队。`, task };
    }
    await appendChat(workspace, stateDir, team.id, {
        from: 'leader',
        to: member.name,
        kind: 'assignment',
        content: `【${next.id}】${next.subject}（队首自动派发）`,
        taskId: next.id,
    });
    return { report: `${task.id} 验收通过；${member.name} 的队首任务 ${next.id}「${next.subject}」已自动派发。`, task };
}

/**
 * 打回返工分支：revisionCount+1，投递返工指令成功才把任务置 active。
 * F-11：投递失败（成员离线/不在队里/无子会话）时任务退回 reported（待验收）而不是悬挂在 active，
 * 并在 report 里明确告知 leader 可等成员上线后重新打回或 @ 催办——reported 态可被再次验收/打回，
 * 任务不会卡在无人推进的 active 上。调用方持有团队锁。
 */
async function reviseReviewedTask(ctx, config, runtime, { workspace, stateDir, team, task, member, captainAgent, note }) {
    const revisionNote = String(note ?? '').trim();
    if (revisionNote === '')
        throw new PanelError(400, '打回（revision）必须写 note 说清改什么');
    task.revisionCount = (Number(task.revisionCount) || 0) + 1;
    task.reviewNote = revisionNote;
    let delivered = false;
    let failReason = '';
    if (member === undefined || member.status === 'removed') {
        failReason = `成员 ${task.assignee} 不在队里`;
    }
    else if (member.id !== undefined) {
        const mode = await deliverToMemberAny(ctx, captainAgent, member, buildTaskPrompt(task, { reopen: true }), true);
        if (mode.startsWith('offline'))
            failReason = mode.slice('offline:'.length);
        else
            delivered = true;
    }
    else {
        // 成员还没建过子会话（理论上不会发生：active 过必有 id）——兜底直接派发。
        try {
            await dispatchQueuedTask(ctx, captainAgent, team, member, task, config, runtime);
            delivered = true;
        }
        catch (error) {
            failReason = String(error?.message ?? error);
        }
    }
    if (delivered) {
        task.status = 'active';
        task.dispatchedAt = Date.now();
    }
    else {
        // 投递失败：退回待验收（reported），保留本次 revisionCount/reviewNote 记录。
        task.status = 'reported';
    }
    await writeTeam(workspace, stateDir, team);
    await appendChat(workspace, stateDir, team.id, {
        from: 'leader',
        to: task.assignee,
        kind: 'review',
        content: delivered
            ? `返工指令 ${task.id}（第 ${task.revisionCount} 次）：${revisionNote}`
            : `返工指令 ${task.id}（第 ${task.revisionCount} 次）投递失败（${failReason}），任务退回待验收：${revisionNote}`,
        taskId: task.id,
    });
    if (delivered)
        return { report: `${task.id} 已打回给 ${member.name}（返工指令已投递），任务回到进行中。`, task };
    return { report: `${task.id} 已打回（第 ${task.revisionCount} 次），但投递失败：${failReason}；任务已退回 reported（待验收），未悬挂在 active。成员上线后可重新打回或 @${task.assignee} 催办。`, task };
}

/**
 * 面板撤单：允许取消 queued 或 active 任务并置为 cancelled，记入群聊流；
 * active 时尝试中断成员子会话（会话本体成员不打断其会话）；done / cancelled 抛 409。
 * 返回 { report, task }。
 */
export async function cancelTaskFromPanel(ctx, config, { workspace, teamId, taskId, reason }) {
    const stateDir = config.stateDir;
    const id = requiredText(taskId, '缺少任务编号（taskId）');
    const cancelReason = optionalText(reason);
    const result = await withTeamMutation(workspace, stateDir, teamId, async () => {
        const team = requireTeamForPanel(workspace, stateDir, teamId, '撤单');
        const task = team.tasks.find(entry => entry.id === id);
        if (task === undefined)
            throw new PanelError(404, `任务不存在：${id}`);
        if (task.status !== 'queued' && task.status !== 'active')
            throw new PanelError(409, `任务 ${id} 状态是 ${task.status}，只有 queued（排队中）或 active（进行中）的任务能撤销`);
        const wasActive = task.status === 'active';
        const member = team.members.find(entry => entry.name === task.assignee);
        task.status = 'cancelled';
        task.closedAt = Date.now();
        if (cancelReason !== undefined && cancelReason !== '')
            task.cancelReason = cancelReason;
        await writeTeam(workspace, stateDir, team);
        const captainAgent = resolveCaptainAgent(ctx, team);
        const interrupted = wasActive && member !== undefined && member.status !== 'removed'
            ? tryInterruptMember(ctx, captainAgent, member)
            : false;
        await appendChat(workspace, stateDir, team.id, {
            from: 'leader',
            to: task.assignee,
            kind: 'system',
            content: `撤单 ${task.id}「${task.subject}」${cancelReason !== undefined && cancelReason !== '' ? `：${cancelReason}` : ''}`,
            taskId: task.id,
        });
        let note = '';
        if (wasActive) {
            if (member?.source === 'session')
                note = '（会话本体成员，未中断其会话）';
            else if (interrupted)
                note = '（已中断成员子会话）';
            else
                note = '（成员无在线子会话，未中断）';
        }
        let tail = '';
        if (member !== undefined && member.status !== 'removed') {
            const remaining = memberQueuedTasks(team, member.name).length;
            if (remaining > 0)
                tail = `；${member.name} 队列中还有 ${remaining} 个排队任务`;
        }
        return { report: `任务 ${task.id}「${task.subject}」已撤销${note}${tail}。`, task };
    });
    return toStrictJson(result);
}

/**
 * 面板雇人：与 devteam_hire 同一套校验（在队成员上限、重名、角色/参数非法）。
 * 不立即创建子会话（首次派单时才创建）；provider 可选，空则交给路由解析反查/回退。
 * 返回 { report, member }。
 */
export async function hireMemberFromPanel(ctx, config, { workspace, teamId, name, role, provider, model, reasoningEffort }) {
    const stateDir = config.stateDir;
    const maxMembers = config.maxMembers;
    const memberName = requiredText(name, '成员名不能为空（name）');
    const roleRequest = requiredText(role, '角色不能为空（role）');
    const result = await withTeamMutation(workspace, stateDir, teamId, async () => {
        const team = requireTeamForPanel(workspace, stateDir, teamId, '雇人');
        let member;
        try {
            member = buildMemberRecord(team, { name: memberName, role: roleRequest, provider, model, reasoningEffort });
        }
        catch (error) {
            throw new PanelError(400, String(error?.message ?? error));
        }
        if (team.members.some(entry => entry.name === member.name))
            throw new PanelError(409, `已有同名成员：${member.name}`);
        if (activeMembersOf(team).length >= maxMembers)
            throw new PanelError(409, `成员数已达上限 ${maxMembers}，先移除成员再雇`);
        team.members.push(member);
        await writeTeam(workspace, stateDir, team);
        await appendChat(workspace, stateDir, team.id, {
            from: 'leader',
            kind: 'system',
            content: `新成员加入：${member.name}（${member.roleTitle}，role=${member.role}）。`,
        });
        return { report: `已加入 ${member.name}（${member.roleTitle}）。首次派单时才创建其子会话。`, member };
    });
    return toStrictJson(result);
}

/**
 * 面板退休：与 devteam_fire 同一套逻辑——置 removed、尝试中断子会话、
 * 其排队任务留在队里待改派。返回 { report }。
 */
export async function fireMemberFromPanel(ctx, config, { workspace, teamId, name, reason }) {
    const stateDir = config.stateDir;
    const memberName = requiredText(name, '缺少成员名（name）');
    const fireReason = optionalText(reason);
    const result = await withTeamMutation(workspace, stateDir, teamId, async () => {
        const team = requireTeamForPanel(workspace, stateDir, teamId, '移除成员');
        const member = team.members.find(entry => entry.name === memberName);
        if (member === undefined)
            throw new PanelError(404, `成员不存在：${memberName}`);
        if (member.status === 'removed')
            return { report: `${member.name} 已经移除过了。` };
        const captainAgent = resolveCaptainAgent(ctx, team);
        member.status = 'removed';
        member.removedAt = Date.now();
        member.fireReason = fireReason;
        tryInterruptMember(ctx, captainAgent, member);
        const orphaned = memberQueuedTasks(team, member.name);
        // F-11：成员退休时，其进行中（active）任务无人可推进——标为 cancelled 并注明原因，可改派他人。
        const abandoned = team.tasks.filter(entry => entry.assignee === member.name && entry.status === 'active');
        const abandonedAt = Date.now();
        const abandonReason = `成员 ${member.name} 已退休，任务自动取消（可改派他人）${fireReason !== undefined && fireReason !== '' ? `：${fireReason}` : ''}`;
        for (const entry of abandoned) {
            entry.status = 'cancelled';
            entry.closedAt = abandonedAt;
            entry.cancelReason = abandonReason;
        }
        await writeTeam(workspace, stateDir, team);
        const orphanNotes = [
            orphaned.length > 0 ? `其 ${orphaned.length} 个排队任务待改派` : '',
            abandoned.length > 0 ? `其 ${abandoned.length} 个进行中任务（${abandoned.map(entry => entry.id).join('、')}）已自动取消，可改派` : '',
        ].filter(text => text !== '').join('；');
        await appendChat(workspace, stateDir, team.id, {
            from: 'leader',
            kind: 'system',
            content: `成员移除：${member.name}${fireReason !== undefined && fireReason !== '' ? `（${fireReason}）` : ''}。${orphanNotes !== '' ? `${orphanNotes}。` : ''}`,
        });
        return { report: `${member.name} 已移除${orphanNotes !== '' ? `；${orphanNotes}` : ''}。`, cancelledTasks: abandoned.map(entry => entry.id), orphanedTasks: orphaned.map(entry => entry.id) };
    });
    return toStrictJson(result);
}

/**
 * 面板直聊 / 催一下：语义对齐 devteam_ask（不建任务单）。
 * 先记群聊流再投递（投递失败也不丢消息）；成员无子会话抛 409。
 * 返回 { mode, report, member }，mode 为 'steer' | 'queue' | 'offline:<原因>'。
 */
export async function askMemberFromPanel(ctx, config, { workspace, teamId, member: memberName, message, captain }) {
    const stateDir = config.stateDir;
    const name = requiredText(memberName, '缺少成员名（member）');
    const text = requiredText(message, '消息内容不能为空（message）');
    const result = await withTeamMutation(workspace, stateDir, teamId, async () => {
        const team = requireTeamForPanel(workspace, stateDir, teamId, '直聊成员');
        const member = team.members.find(entry => entry.name === name && entry.status !== 'removed');
        if (member === undefined)
            throw new PanelError(404, `成员不存在或已移除：${name}`);
        if (member.id === undefined)
            throw new PanelError(409, `成员「${member.name}」还没有子会话（从未派过单），先派一单任务再直聊`);
        const captainAgent = captain ?? resolveCaptainAgent(ctx, team);
        await appendChat(workspace, stateDir, team.id, {
            from: 'leader',
            to: member.name,
            kind: 'direct',
            content: text,
        });
        const mode = await deliverToMemberAny(ctx, captainAgent, member, text, true);
        if (mode === 'steer')
            return { mode, report: `已发给 ${member.name}（并入当前执行）。`, member: member.name };
        if (mode === 'queue')
            return { mode, report: `已发给 ${member.name}（已排队投递）。`, member: member.name };
        return { mode, report: `未送达：${mode.slice('offline:'.length)}；消息已记入群聊流。`, member: member.name };
    });
    return toStrictJson(result);
}

/** 成员直聊内容上限（字符数）：超过直接报错，不静默截断。 */
export const PEER_CONTENT_MAX = 4000;

/** 判断一个 agent 是否是任意未解散团队的队长（用于给 leader 误调 devteam_peer 时给出正确指引）。 */
function isTeamCaptain(ctx, agent, workspace, stateDir) {
    const liveId = canonicalSessionId(ctx, agent.id);
    const roots = [workspace, ...listRegistryWorkspacesSync().filter(entry => entry !== workspace)];
    for (const root of roots) {
        for (const team of listTeamsSync(root, stateDir)) {
            if (team.dissolvedAt !== undefined)
                continue;
            if (team.captainSessionId === liveId || canonicalSessionId(ctx, team.captainSessionId) === liveId)
                return true;
        }
    }
    return false;
}

/** 拼装发给队友的直聊投递文本（带来源与规则提醒，避免对方误当成新任务）。 */
function buildPeerPrompt(teamName, from, content) {
    return [
        `[dev-team 成员直聊] 队友「${from}」在团队「${teamName}」里对你说：`,
        content,
        '',
        '（这是执行层协调，不是新任务：只对齐接口字段/契约/错误码/数据格式/时序/组件归属/测试数据；不要接新任务、不要改验收标准或范围——那要队长定。结论写进你的 devteam_report 的 summary / upstream_impact。）',
    ].join('\n');
}

/** 把 peer 投递结果翻译成给发送成员看的汇报文案。 */
function peerDeliveryReport(to, mode, busy) {
    if (mode === 'steer')
        return `已送达 ${to}（并入其当前执行；群聊流已记 peer 消息）。`;
    if (mode === 'queue' && busy)
        return `已排队：${to} 正在作业，消息排在其当前步骤之后投递（不打断当前步骤；群聊流已记 peer 消息）。`;
    if (mode === 'queue')
        return `已排队投递：${to} 当前离线，消息已排队，待其下次上线/恢复后送达（群聊流已记 peer 消息）。`;
    const reason = mode.startsWith('offline:') ? mode.slice('offline:'.length) : mode;
    return `对方离线/无会话：${reason}；消息已写入群聊日志（kind=peer），但本次未送达对方会话；待其上线后可由队长用 devteam_ask 转达，或在群聊面板查看。`;
}

/**
 * 成员直聊（devteam_peer 的核心操作）：团队成员之间做执行层协调，并在群聊流留痕。
 * - 只允许在册成员调用；leader 调用给指引，非成员报错。
 * - 校验（全部在团队锁内、基于最新 team.json）：团队未解散、to 是未移除的队友且不是自己、content 非空且 ≤ PEER_CONTENT_MAX。
 * - 先 appendChat 写 { from, to, kind: 'peer', content }（校验失败不写），再投递：
 *   目标空闲 → 立即送达（steer）；目标作业中（有 active 任务）→ 排队不打断；目标离线/无会话 → 明确结果不抛异常。
 * 返回 { mode: 'steer'|'queue'|'offline:...', report, to }。
 */
export async function peerMessageFromMember(ctx, config, { memberAgent, to, content }) {
    const stateDir = config.stateDir;
    const workspace = workspaceOf(memberAgent);
    const found = findTeamForMember(ctx, workspace, stateDir, memberAgent);
    if (found === undefined) {
        if (isTeamCaptain(ctx, memberAgent, workspace, stateDir))
            throw new Error('devteam_peer 只能由团队成员调用：leader 联系成员请用 devteam_ask（面板直聊）或群聊面板 @成员，不能用成员直聊工具');
        throw new Error('devteam_peer 只能由团队成员在子会话内调用：你不是任何 dev-team-chat 团队的在册成员');
    }
    const targetName = String(to ?? '').trim();
    if (targetName === '')
        throw new Error('缺少收件成员名（to 必填：队内成员名字，不带前缀）');
    const text = String(content ?? '').trim();
    if (text === '')
        throw new Error('直聊内容不能为空（content 必填）');
    // F-27：按 Unicode 码点计数（Array.from），与 README「≤4000 字符」口径一致；
    // 4000 个 emoji 不再被 UTF-16 码元数误判为 8000。
    const charCount = Array.from(text).length;
    if (charCount > PEER_CONTENT_MAX)
        throw new Error(`直聊内容超过上限 ${PEER_CONTENT_MAX} 字符（当前 ${charCount} 字符），请精简后再发`);
    const root = found.workspaceRoot;
    return withTeamMutation(root, stateDir, found.team.id, async () => {
        const team = readTeamSync(root, stateDir, found.team.id);
        if (team === undefined)
            throw new Error('团队记录不存在');
        if (team.dissolvedAt !== undefined)
            throw new Error(`团队「${team.name}」已解散，不能直聊`);
        const liveId = canonicalSessionId(ctx, memberAgent.id);
        const sender = team.members.find(entry => entry.name === found.member.name && entry.status !== 'removed'
            && (entry.id === liveId || canonicalSessionId(ctx, entry.id) === liveId));
        if (sender === undefined)
            throw new Error('你已不在该团队的成员名单里');
        if (targetName === sender.name)
            throw new Error(`不能给自己发直聊消息（to="${targetName}"）`);
        const target = team.members.find(entry => entry.name === targetName && entry.status !== 'removed');
        if (target === undefined) {
            const peers = activeMembersOf(team).map(entry => entry.name).filter(name => name !== sender.name);
            throw new Error(`成员不存在或已移除：${targetName}${peers.length > 0 ? `（可直聊的队友：${peers.join('、')}）` : ''}`);
        }
        await appendChat(root, stateDir, team.id, {
            from: sender.name,
            to: target.name,
            kind: 'peer',
            content: text,
        });
        const busy = memberIsBusy(team, target.name);
        let mode;
        if (target.id === undefined) {
            mode = `offline:成员「${target.name}」还没有子会话（从未被派过单或刚入队），当前无法投递`;
        }
        else {
            const captainAgent = resolveCaptainAgent(ctx, team);
            mode = await deliverToMemberAny(ctx, captainAgent, target, buildPeerPrompt(team.name, sender.name, text), !busy);
        }
        return { mode, report: peerDeliveryReport(target.name, mode, busy), to: target.name };
    });
}

/**
 * 建队级互斥锁（F-6/F-7）：按「工作区 + stateDir + 基础 teamId」串行化同名建队，
 * 锁内再选可用后缀 ID，保证并发同名建队各自拿到互不相同的目录，不覆盖已有团队。
 */
async function withTeamCreateLock(workspace, stateDir, baseId, mutate) {
    return withTeamLock(`team-create:${canonicalWorkspaceRoot(workspace)}:${canonicalStateDir(stateDir)}:${baseId}`, mutate);
}

/** 选出首个可用的团队 ID（baseId、baseId-2、baseId-3 …）；调用方须持有建队级锁。 */
function pickAvailableTeamId(workspace, stateDir, baseId) {
    let candidate = baseId;
    let suffix = 1;
    while (readTeamSync(workspace, stateDir, candidate) !== undefined || existsSync(teamDir(workspace, stateDir, candidate))) {
        suffix += 1;
        candidate = `${baseId}-${suffix}`;
    }
    return candidate;
}

/** Windows 保留设备名（CON/PRN/AUX/NUL/COM1-9/LPT1-9）：作为团队目录名会在建目录时失败（500）。 */
const WINDOWS_RESERVED_TEAM_BASE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/;

/**
 * F-26：团队名 → 基础 teamId，并在建队入口拦截 Windows 保留设备名（抛 PanelError 400）。
 * 只拦建队入口，不改 sanitizeKey 的 key 形态，存量团队 id 不受影响。
 */
function teamIdBaseFromName(name) {
    const baseId = sanitizeKey(name);
    if (WINDOWS_RESERVED_TEAM_BASE.test(baseId))
        throw new PanelError(400, `团队名「${name}」不可用：${baseId.toUpperCase()} 是 Windows 保留设备名，请换一个名字`);
    return baseId;
}

/**
 * 面板模板建群：语义对齐 devteam_create_team，队长由面板传入当前会话 id。
 * F-1：工作区不再信任调用方传入的 workspace，一律以队长在线会话的 cwd 为准。
 * 同一会话允许多个团队；同名团队自动加 -2/-3 后缀（建队级锁内选 ID）；建队后写入 writeLock 并挂载队长写锁。
 * 返回 { team: teamSnapshot, report, teamId }。
 */
export async function createTeamFromPanel(ctx, config, { workspace, name, description, roster, captainSessionId }) {
    const stateDir = config.stateDir;
    const maxMembers = config.maxMembers;
    const sessionInput = requiredText(captainSessionId, '缺少队长会话 id（captainSessionId）');
    const liveId = canonicalSessionId(ctx, sessionInput);
    const captain = ctx?.agents?.get?.(liveId) ?? ctx?.agents?.get?.(sessionInput);
    if (captain === undefined)
        throw new PanelError(404, '队长会话不在线（请先切换到目标会话再模板建群）');
    // F-1：忽略入参 workspace，工作区只认队长在线会话的 cwd。
    const ws = workspaceOf(captain);
    const teamName = String(name ?? '').trim()
        || String(captain?.session?.header?.title ?? '').trim()
        || '群聊';
    const baseId = teamIdBaseFromName(teamName);
    const rosterEntries = Array.isArray(roster) ? roster : [];
    if (rosterEntries.length > maxMembers)
        throw new PanelError(409, `名单 ${rosterEntries.length} 人超过成员上限 ${maxMembers}`);
    return withTeamCreateLock(ws, stateDir, baseId, async () => {
        // 建队级锁内选 id：并发建同名团队时顺延后缀，不覆盖已有团队。
        const teamId = pickAvailableTeamId(ws, stateDir, baseId);
        return withTeamMutation(ws, stateDir, teamId, async () => {
        const team = createTeamRecord({
            name: teamName,
            description,
            captainSessionId: captain.id,
        });
        team.id = teamId;
        team.writeLock = true;
        const names = new Set();
        for (const entry of rosterEntries) {
            let member;
            try {
                member = buildMemberRecord(team, entry);
            }
            catch (error) {
                throw new PanelError(400, String(error?.message ?? error));
            }
            if (names.has(member.name))
                throw new PanelError(409, `成员名重复：${member.name}`);
            names.add(member.name);
            team.members.push(member);
        }
        await ensureTeamDir(ws, stateDir, team.id);
        await writeTeam(ws, stateDir, team);
        await registerWorkspaceInRegistry(ws);
        // 与 devteam_create_team 一致：对队长会话挂写工具硬约束（工具集已注册时生效）。
        let lockedNow = false;
        try {
            lockedNow = (await afterCaptainResolved?.(captain)) === true;
        }
        catch (error) {
            ctx?.logger?.warn?.(`dev-team-chat: 面板建群挂载队长写锁失败: ${String(error)}`);
        }
        const lockNotice = writeLockNotice(lockedNow);
        await appendChat(ws, stateDir, team.id, {
            from: 'system',
            kind: 'system',
            content: `团队「${teamName}」建立。成员：${team.members.map(m => `${m.name}(${m.role})`).join('、') || '（空，用 devteam_hire 加人）'}。流程：用户指令 → leader 派单 → 成员完成并 devteam_report → leader 验收 → 通过后自动派队首。${lockNotice}`,
        });
        const rosterText = team.members.map(m => `- ${m.name}（${m.roleTitle}，role=${m.role}${m.model !== undefined ? `，model=${m.model}` : ''}）`).join('\n');
        const report = [
            `团队「${teamName}」已建立（状态目录 ${stateDir}/${team.id}/）。`,
            rosterText === '' ? '当前没有成员。' : `成员：\n${rosterText}`,
            lockedNow
                ? '已启用 leader 硬约束（写锁）：队长会话的 edit/write/apply_patch 已禁用——想改文件一律写任务书派单（devteam_dispatch）；验收抽查用读文件/跑命令不受影响。解散团队（devteam_dissolve）才解除。'
                : 'leader 硬约束（写锁）挂载中/暂未生效：宿主工具集可能尚未就绪，会自动重试；写锁生效前也请只写任务书派单（devteam_dispatch），不要亲自改文件。',
            '下一步：用 devteam_dispatch 给成员派任务；首次派单会自动创建成员子会话（不额外消耗模型调用）。',
        ].join('\n');
        return toStrictJson({ team: teamSnapshot(team), report, teamId: team.id });
        });
    });
}

/**
 * 面板一键对齐全队模型：空闲成员（非 removed 且无进行中任务）统一写入
 * provider/model/reasoningEffort（空串归一 undefined）；作业中的成员跳过不动。
 * 返回 { updated, skipped, report }。
 */
export async function alignTeamModelFromPanel(ctx, config, { workspace, teamId, provider, model, reasoningEffort }) {
    const stateDir = config.stateDir;
    const nextProvider = String(provider ?? '').trim() || undefined;
    const nextModel = String(model ?? '').trim() || undefined;
    const nextEffort = String(reasoningEffort ?? '').trim() || undefined;
    return withTeamMutation(workspace, stateDir, teamId, async () => {
        const team = requireTeamForPanel(workspace, stateDir, teamId, '对齐模型');
        const updated = [];
        const skipped = [];
        for (const entry of team.members) {
            if (entry.status === 'removed')
                continue;
            if (memberIsBusy(team, entry.name)) {
                skipped.push(entry.name);
                continue;
            }
            entry.provider = nextProvider;
            entry.model = nextModel;
            entry.reasoningEffort = nextEffort;
            updated.push(entry.name);
        }
        const modelLabel = nextModel ?? '默认';
        const effortLabel = nextEffort !== undefined ? ` / 思考 ${nextEffort}` : '';
        await writeTeam(workspace, stateDir, team);
        await appendChat(workspace, stateDir, team.id, {
            from: 'user',
            kind: 'user',
            content: `（一键对齐全队模型：${modelLabel}${effortLabel}；已更新 ${updated.length} 人，跳过 ${skipped.length} 个作业中）`,
        });
        const report = `已对齐全队模型为 ${modelLabel}${effortLabel}：更新 ${updated.length} 人${updated.length > 0 ? `（${updated.join('、')}）` : ''}${skipped.length > 0 ? `，跳过 ${skipped.length} 个作业中成员（${skipped.join('、')}）` : ''}；下次派单生效。`;
        return { updated, skipped, report };
    });
}

// ============================================================================
// 群聊列表管理：删除团队（用户 BACKLOG：可手动删除无用群聊）
// ============================================================================

/** 判断 target 是否严格位于 base 之内（不含 base 本身）；越界、跨盘返回 false。 */
export function isPathInside(base, target) {
    const rel = relative(resolve(base), resolve(target));
    return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

/**
 * 删除前的目录安全校验：团队目录必须严格位于状态目录之内。
 * 先做词法校验（path.resolve + path.relative），目录存在时再做 realpath 校验防符号链接逃逸。
 * 校验通过返回解析后的绝对路径；越界抛 PanelError(403)，不执行任何删除。
 */
export function resolveTeamDirForDelete(stateRootInput, teamDirInput) {
    const root = resolve(stateRootInput);
    const dir = resolve(teamDirInput);
    // F-25：越界报错文案不回显服务器绝对目录，只给固定说明。
    if (!isPathInside(root, dir))
        throw new PanelError(403, '拒绝删除：团队目录不在状态目录内');
    if (existsSync(dir)) {
        let realRoot = root;
        let realDir = dir;
        try {
            realRoot = realpathSync(root);
            realDir = realpathSync(dir);
        }
        catch {
            // 目录刚被并发删除等情况：退回词法校验结论，由后续 rmSync(force) 幂等收尾。
        }
        if (!isPathInside(realRoot, realDir))
            throw new PanelError(403, '拒绝删除：团队目录经符号链接指向状态目录之外');
    }
    return dir;
}

/**
 * 面板删除群聊：锁内重读 → 校验 → 中断成员子会话（best-effort）→ 删除整个团队目录。
 * - 团队不存在 404；未解散且仍有未完成任务（queued/active/reported）时 409（带 code:'team-busy'），
 *   需显式 force:true 才允许强制删除；已解散团队可直接删除。
 * - 删除前校验团队目录位于状态目录内（词法 + realpath），越界抛 403 不删。
 * - 返回 { report, deleted }。
 */
export async function deleteTeamFromPanel(ctx, config, { workspace, teamId, force }) {
    const stateDir = config.stateDir;
    return withTeamMutation(workspace, stateDir, teamId, async () => {
        const team = readTeamSync(workspace, stateDir, teamId);
        if (team === undefined)
            throw new PanelError(404, `团队不存在：${teamId}`);
        const unfinishedStatuses = new Set(['queued', 'active', 'reported']);
        const tasks = Array.isArray(team.tasks) ? team.tasks : [];
        const pendingTasks = tasks.filter(task => unfinishedStatuses.has(task.status));
        const members = Array.isArray(team.members) ? team.members : [];
        const activeMembers = members.filter(member => member.status !== 'removed' && memberIsBusy(team, member.name));
        const pendingCount = Math.max(pendingTasks.length, activeMembers.length);
        if (team.dissolvedAt === undefined && pendingCount > 0 && force !== true) {
            const busy = new PanelError(409, `团队「${team.name}」仍有未完成任务（${pendingCount} 个），确认强制删除请带 force:true`);
            busy.code = 'team-busy';
            throw busy;
        }
        // 删除前做安全路径校验：状态根目录 = resolve(workspace, stateDir)，目标 = teamDir(workspace, stateDir, teamId)。
        const stateRoot = resolve(workspace, stateDir);
        const dir = resolveTeamDirForDelete(stateRoot, teamDir(workspace, stateDir, teamId));
        // 尽力中断仍在运行的成员子会话（会话本体成员不打断；任何异常都不阻塞删除）。
        const captainAgent = resolveCaptainAgent(ctx, team);
        for (const member of members) {
            if (member.status === 'removed' || typeof member.id !== 'string' || member.id === '')
                continue;
            try {
                tryInterruptMember(ctx, captainAgent, member);
            }
            catch {
                // 中断失败不影响删除。
            }
        }
        rmSync(dir, { recursive: true, force: true });
        // 写锁收尾（与 devteam_dissolve 同语义）：强删未解散团队后，若该队长名下已无其他活跃且
        // writeLock=true 的团队，释放其 captainWriteLocks 条目（dispose + delete）；否则保持锁不动。
        // best-effort：释放失败只记日志，不阻塞删除结果。
        try {
            await captainWriteLockReleaser?.(workspace, team.captainSessionId, stateDir);
        }
        catch (error) {
            ctx?.logger?.warn?.(`dev-team-chat: 删除团队后释放 leader 写锁失败（不影响删除结果）: ${String(error)}`);
        }
        return { report: `已删除群聊「${team.name}」`, deleted: teamId };
    });
}

/**
 * 注册全部工具。返回注销函数数组（index.js 收进 ctx.effect）。
 */
export function registerTeamTools(ctx, config, runtime) {
    const stateDir = config.stateDir;
    const maxMembers = config.maxMembers;

    // ---- leader 写锁（硬约束：建群后 leader 只统筹不干活）----
    // 建群时对队长会话禁用写文件工具；想改文件只剩一条路：写任务书派单。
    // 解除唯一途径：用户解散团队（devteam_dissolve）。writeLock 标志落盘，
    // leader 工具每次执行时自愈重挂（宿主重启/插件重载后锁自动恢复）。
    const WRITE_LOCK_DENY = ['edit', 'write', 'apply_patch'];
    const captainWriteLocks = new Map();
    /** 写锁 map 的规范键：经 canonicalSessionId 归一（会话续命后统一归到当前活会话 id）。 */
    function writeLockKeyOf(sessionId) {
        return canonicalSessionId(ctx, sessionId);
    }
    /** 找写锁条目当前挂在哪个 key 下（迁移/回滚时用，不依赖闭包捕获的旧 key）。 */
    function writeLockKeyOfEntry(entry) {
        for (const [key, value] of captainWriteLocks) {
            if (value === entry)
                return key;
        }
        return undefined;
    }
    /** 收集所有归一后指向同一队长会话的写锁条目（兼容续命前旧 key 与续命后新 key 并存）。 */
    function collectWriteLockEntries(captainSessionId) {
        const canonicalId = writeLockKeyOf(captainSessionId);
        const matched = [];
        for (const [key, entry] of captainWriteLocks) {
            if (key === captainSessionId || key === canonicalId || writeLockKeyOf(key) === canonicalId)
                matched.push({ key, entry });
        }
        return { canonicalId, matched };
    }
    /**
     * F-22：把旧 key（续命前 id）下归一后指向同一会话的条目迁移到规范键，同一会话只留一条：
     * 规范键已有条目时旧条目全部算多余；没有时复用已挂载成功的旧条目（避免重复 restrict）。
     * 返回迁移后多余的旧条目（调用方负责 dispose）。
     */
    function migrateLegacyWriteLocks(canonicalId) {
        const legacy = [];
        for (const key of [...captainWriteLocks.keys()]) {
            if (key !== canonicalId && writeLockKeyOf(key) === canonicalId)
                legacy.push({ key, entry: captainWriteLocks.get(key) });
        }
        if (legacy.length === 0)
            return [];
        for (const item of legacy)
            captainWriteLocks.delete(item.key);
        if (captainWriteLocks.has(canonicalId))
            return legacy.filter(item => item.entry !== undefined);
        const reusable = legacy.find(item => typeof item.entry?.dispose === 'function')
            ?? legacy.find(item => item.entry?.pending === true)
            ?? legacy[0];
        if (reusable !== undefined && reusable.entry !== undefined)
            captainWriteLocks.set(canonicalId, reusable.entry);
        return legacy.filter(item => item !== reusable);
    }
    /** 释放并注销若干写锁条目；返回 { disposed, hadDispose, failed }。 */
    function disposeWriteLockEntries(items) {
        let disposed = false;
        let hadDispose = false;
        let failed = false;
        for (const { key, entry } of items) {
            if (captainWriteLocks.get(key) === entry)
                captainWriteLocks.delete(key);
            if (typeof entry?.dispose !== 'function')
                continue;
            hadDispose = true;
            try {
                entry.dispose();
                disposed = true;
            }
            catch (error) {
                failed = true;
                ctx.logger?.warn?.(`dev-team-chat: 解除 leader 写锁失败: ${error?.message ?? error}`);
            }
        }
        return { disposed, hadDispose, failed };
    }
    /**
     * 按队长找活跃团队（可多队）：队长的会话 id 与落盘 captainSessionId 都先经
     * canonicalSessionId 归一（会话续命后 agent.id 变新，旧 id 仍能解析到活会话），
     * 命中后若存量 id 是旧值就自愈回写，之后比对直接命中。
     */
    async function findActiveTeamByCaptain(workspace, captain) {
        const liveId = canonicalSessionId(ctx, captain.id);
        const team = listTeamsSync(workspace, stateDir).find(t =>
            t.dissolvedAt === undefined && canonicalSessionId(ctx, t.captainSessionId) === liveId);
        if (team === undefined)
            return undefined;
        if (team.captainSessionId !== liveId) {
            try {
                await withTeamLock(teamLockKey(workspace, stateDir, team.id), async () => {
                    const fresh = readTeamSync(workspace, stateDir, team.id);
                    if (fresh !== undefined && fresh.dissolvedAt === undefined && fresh.captainSessionId !== liveId) {
                        fresh.captainSessionId = liveId;
                        fresh.updatedAt = new Date().toISOString();
                        await writeTeam(workspace, stateDir, fresh);
                    }
                });
            }
            catch (error) {
                ctx.logger?.warn?.(`dev-team-chat: 队长会话 id 自愈失败: ${String(error)}`);
            }
        }
        return team;
    }

    async function restrictCaptainTools(captain, deny) {
        const tools = captain?.ctx?.tools;
        if (tools === undefined || typeof tools.restrict !== 'function')
            return undefined;
        return startMemberWithLenientFilter(filter => tools.restrict(filter), { deny }, deny);
    }
    // 按队长会话 id 找活跃团队（写锁挂载用）：先精确匹配，再 canonical 归一
    // 比对——队长会话续命后 session id 会变，team.captainSessionId 记的是建群时的旧 id；
    // 与异步版 findActiveTeamByCaptain 同语义：只认未解散的团队。
    function findActiveTeamByCaptainSync(workspace, captainSessionId) {
        const teams = listTeamsSync(workspace, stateDir);
        for (const team of teams) {
            if (team.dissolvedAt === undefined && team.captainSessionId === captainSessionId)
                return team;
        }
        for (const team of teams) {
            if (team.dissolvedAt === undefined && team.captainSessionId !== undefined
                && canonicalSessionId(ctx, team.captainSessionId) === captainSessionId)
                return team;
        }
        return undefined;
    }
    // F-12：写锁挂载失败（宿主工具集未就绪 / restrict 抛错）时移除占位条目并退避重试，
    // 不再永久跳过；成功前不向用户宣称「硬约束已生效」（条目只有拿到 dispose 才算挂载完成）。
    const WRITE_LOCK_MAX_ATTEMPTS = 5;
    const WRITE_LOCK_RETRY_BASE_MS = 50;
    function ensureCaptainWriteLock(captain) {
        if (captain?.id === undefined)
            return Promise.resolve(false);
        // F-22：写锁 map 以 canonical id 为键；旧 key（续命前 id）条目先迁移/去重，避免新旧双条目。
        const key = writeLockKeyOf(captain.id);
        const duplicates = migrateLegacyWriteLocks(key);
        if (duplicates.length > 0)
            disposeWriteLockEntries(duplicates);
        const existing = captainWriteLocks.get(key);
        if (existing !== undefined) {
            // 已挂载成功，或正在挂载中：都不重复挂。
            if (existing.pending === true)
                return existing.mountPromise ?? Promise.resolve(false);
            if (typeof existing.dispose === 'function')
                return Promise.resolve(true);
            captainWriteLocks.delete(key);
        }
        const workspace = workspaceOf(captain);
        const team = findActiveTeamByCaptainSync(workspace, captain.id);
        if (team === undefined || team.writeLock !== true)
            return Promise.resolve(false);
        const entry = { dispose: undefined, pending: true, attempts: 0 };
        captainWriteLocks.set(key, entry);
        const attempt = async () => {
            entry.attempts += 1;
            try {
                const dispose = await restrictCaptainTools(captain, WRITE_LOCK_DENY);
                if (typeof dispose !== 'function')
                    throw new Error('宿主 tools.restrict 未就绪（未返回注销函数）');
                if (writeLockKeyOfEntry(entry) === undefined) {
                    // 挂载期间已被解散/替换：立刻回滚刚挂上的约束，避免成为孤儿锁。
                    try {
                        dispose();
                    }
                    catch {
                        // 忽略回滚失败
                    }
                    return false;
                }
                entry.dispose = dispose;
                entry.pending = false;
                ctx.logger?.info?.(`dev-team-chat: leader 会话 ${captain.id} 写工具硬约束生效（${WRITE_LOCK_DENY.join('/')} 已禁用）`);
                return true;
            }
            catch (error) {
                const currentKey = writeLockKeyOfEntry(entry);
                if (currentKey !== undefined)
                    captainWriteLocks.delete(currentKey);
                const willRetry = entry.attempts < WRITE_LOCK_MAX_ATTEMPTS;
                ctx.logger?.warn?.(`dev-team-chat: leader 写锁挂载失败（第 ${entry.attempts}/${WRITE_LOCK_MAX_ATTEMPTS} 次）: ${error?.message ?? error}${willRetry ? '，将重试' : '，已达重试上限；下次工具调用/写锁自愈时会再次尝试'}`);
                if (willRetry) {
                    const timer = setTimeout(() => {
                        if (writeLockKeyOfEntry(entry) === undefined)
                            ensureCaptainWriteLock(captain);
                        else
                            void attempt();
                    }, WRITE_LOCK_RETRY_BASE_MS * entry.attempts);
                    timer.unref?.();
                }
                return false;
            }
        };
        const mountPromise = attempt();
        entry.mountPromise = mountPromise;
        return mountPromise;
    }
    afterCaptainResolved = ensureCaptainWriteLock;

    /**
     * 删除团队后的写锁收尾（与 devteam_dissolve 释放语义一致）：
     * - 该队长（captainSessionId 经 canonicalSessionId 归一）名下仍有其他活跃且 writeLock=true 的团队
     *   → 保持锁不动，返回 { released:false, reason:'other-active-team' }；
     * - 否则释放 captainWriteLocks 条目（dispose + delete；条目 key 兼容续命旧 id 与归一后的新 id）。
     * 幂等：该队长已无锁条目（如已解散释放）→ 无操作返回 { released:false, reason:'no-lock-entry' }；
     * 队长会话离线时仍可按落盘 id 归一兜底，不抛错。
     */
    function releaseCaptainWriteLockIfOrphaned(workspace, captainSessionId, stateDirArg) {
        const storedCaptainId = typeof captainSessionId === 'string' ? captainSessionId : '';
        if (storedCaptainId === '')
            return { released: false, reason: 'no-captain' };
        // F-22：收齐所有归一后指向同一队长的条目（续命前后新旧 key 并存时全部释放）。
        const { canonicalId: liveCaptainId, matched } = collectWriteLockEntries(storedCaptainId);
        const otherActive = listTeamsSync(workspace, stateDirArg).some(other =>
            other.dissolvedAt === undefined
            && other.writeLock === true
            && other.captainSessionId !== undefined
            && canonicalSessionId(ctx, other.captainSessionId) === liveCaptainId);
        if (otherActive)
            return { released: false, reason: 'other-active-team' };
        if (matched.length === 0)
            return { released: false, reason: 'no-lock-entry' };
        const result = disposeWriteLockEntries(matched);
        if (result.disposed)
            return { released: true };
        if (result.failed)
            return { released: false, reason: 'dispose-failed' };
        return { released: false, reason: matched.some(item => item.entry?.pending === true) ? 'lock-pending' : 'no-dispose' };
    }
    captainWriteLockReleaser = releaseCaptainWriteLockIfOrphaned;

    const register = definition => ctx.tools.register(Object.assign(definition, {
        environment: 'independent',
        host: 'independent',
    }));
    const disposers = [];
    // 必须经 defineTool 把 DSH 的「隐式参数对象 DSL」编译成标准 JSON Schema 再注册：
    // 直接把 DSL 当 parameters 传下去，发给模型 API 的 parameters 里 description
    // 会是对象 {"type":"string",...}，而 JSON Schema 的 description 关键字必须是
    // string —— DeepSeek 报 Invalid schema ... at '/description'，GLM 报 400/1210。
    const add = definition => disposers.push(register(defineTool(definition)));

    add({
        name: 'devteam_create_team',
        description: '创建群聊开发团队，本会话成为 leader。roster 传入成员名单（name+role）；成员在首次派单时才创建子会话。',
        parameters: {
            name: { type: 'string', required: true, description: '团队名（同时用作状态目录名，建议短小）' },
            description: { type: 'string', description: '团队目标/项目背景，一句话' },
            roster: {
                type: 'array',
                description: '成员名单；省略则先建空队，稍后用 devteam_hire 加人',
                items: {
                    type: 'object',
                    additionalProperties: false,
                    properties: {
                        name: { type: 'string', required: true, description: '成员名（群聊显示名，建议带角色含义）' },
                        role: { type: 'string', required: true, description: '角色（内置 id 或任意名称，如 frontend/backend/qa/auditor/架构师）' },
                        model: { type: 'string', description: '可选模型 id；省略继承 leader 当前模型' },
                        reasoningEffort: { type: 'string', description: '可选推理力度；省略用目标模型默认' },
                    },
                },
            },
        },
        output: { schema: OUTPUT_SCHEMA, render: outputText },
        async execute(args, exec) {
            const captain = requireCaptain(exec, 'devteam_create_team');
            const workspace = workspaceOf(captain);
            // 团队名可省：默认用当前会话标题（用户要求）。一个会话可以建多个群。
            const name = String(args.name ?? '').trim()
                || String(captain?.session?.header?.title ?? '').trim()
                || '群聊';
            const baseId = teamIdBaseFromName(name);
            // F-7：建队级锁内选 teamId（与面板建群共用 withTeamCreateLock/pickAvailableTeamId），
            // 并发同名建队各自拿到独立后缀，不覆盖已有团队。
            return withTeamCreateLock(workspace, stateDir, baseId, async () => {
            const teamId = pickAvailableTeamId(workspace, stateDir, baseId);
            return withTeamMutation(workspace, stateDir, teamId, async () => {
                const team = createTeamRecord({
                    name,
                    description: args.description,
                    captainSessionId: captain.id,
                });
                // 同名团队自动加 -2/-3 后缀：createTeamRecord 的 id 固定取自 sanitizeKey(name)，
                // 这里必须回填上面已算好的 teamId，否则目录、记录与群聊流都会落回 baseId 覆盖首队
                // （与 createTeamFromPanel 的修法一致）。
                team.id = teamId;
                team.writeLock = true;
                const roster = Array.isArray(args.roster) ? args.roster : [];
                if (roster.length > maxMembers)
                    throw new Error(`名单 ${roster.length} 人超过成员上限 ${maxMembers}`);
                const names = new Set();
                for (const entry of roster) {
                    const member = buildMemberRecord(team, entry);
                    if (names.has(member.name))
                        throw new Error(`成员名重复：${member.name}`);
                    names.add(member.name);
                    team.members.push(member);
                }
                await ensureTeamDir(workspace, stateDir, team.id);
                await writeTeam(workspace, stateDir, team);
                await registerWorkspaceInRegistry(workspace);
                const lockedNow = await ensureCaptainWriteLock(captain);
                const lockNotice = writeLockNotice(lockedNow);
                await appendChat(workspace, stateDir, team.id, {
                    from: 'system',
                    kind: 'system',
                    content: `团队「${name}」建立。成员：${team.members.map(m => `${m.name}(${m.role})`).join('、') || '（空，用 devteam_hire 加人）'}。流程：用户指令 → leader 派单 → 成员完成并 devteam_report → leader 验收 → 通过后自动派队首。${lockNotice}`,
                });
                const rosterText = team.members.map(m => `- ${m.name}（${m.roleTitle}，role=${m.role}${m.model !== undefined ? `，model=${m.model}` : ''}）`).join('\n');
                return {
                    report: [
                        `团队「${name}」已建立（状态目录 ${stateDir}/${team.id}/）。`,
                        rosterText === '' ? '当前没有成员。' : `成员：\n${rosterText}`,
                        lockedNow
                            ? '已启用 leader 硬约束（写锁）：本会话的 edit/write/apply_patch 已禁用——想改文件一律写任务书派单（devteam_dispatch）；验收抽查用读文件/跑命令不受影响。解散团队（devteam_dissolve）才解除。'
                            : 'leader 硬约束（写锁）挂载中/暂未生效：宿主工具集可能尚未就绪，会自动重试；写锁生效前也请只写任务书派单（devteam_dispatch），不要亲自改文件。',
                        '下一步：用 devteam_dispatch 给成员派任务；首次派单会自动创建成员子会话（不额外消耗模型调用）。',
                    ].join('\n'),
                };
            });
            });
        },
    });

    add({
        name: 'devteam_dissolve',
        description: '解散当前群聊团队：解除 leader 会话的写工具硬约束（edit/write/apply_patch 恢复可用），团队记录转为只读存档（群聊面板仍可查历史）。解散后本会话可再建新队。',
        parameters: {},
        output: { schema: OUTPUT_SCHEMA, render: outputText },
        async execute(args, exec) {
            const captain = requireCaptain(exec, 'devteam_dissolve');
            const workspace = workspaceOf(captain);
            const team = await findActiveTeamByCaptain(workspace, captain);
            if (team === undefined)
                throw new Error('本会话没有团队（devteam_status 查看）');
            const dissolvedAt = new Date().toISOString();
            const result = await withTeamMutation(workspace, stateDir, team.id, async () => {
                const fresh = readTeamSync(workspace, stateDir, team.id);
                if (fresh === undefined)
                    throw new Error(`团队记录缺失：${team.id}`);
                // F-8：同一队长会话可能同时有多个活跃团队——只有不存在其他活跃且带写锁的团队时，
                // 才解除该会话的写工具硬约束；否则解散 A 队后写锁必须继续对 B 队生效。
                const liveCaptainId = canonicalSessionId(ctx, fresh.captainSessionId);
                const otherActive = listTeamsSync(workspace, stateDir).some(other => other.id !== fresh.id
                    && other.dissolvedAt === undefined
                    && other.writeLock === true
                    && other.captainSessionId !== undefined
                    && canonicalSessionId(ctx, other.captainSessionId) === liveCaptainId);
                if (fresh.dissolvedAt !== undefined)
                    return { report: `团队「${fresh.name}」已经解散（${fresh.dissolvedAt}），无需重复操作。`, stillLocked: otherActive };
                fresh.dissolvedAt = dissolvedAt;
                fresh.writeLock = false;
                fresh.updatedAt = dissolvedAt;
                await writeTeam(workspace, stateDir, fresh);
                await appendChat(workspace, stateDir, fresh.id, {
                    from: 'system',
                    kind: 'system',
                    content: otherActive
                        ? `团队已由用户解散（${dissolvedAt}）。本会话仍有其他活跃团队，写工具硬约束保持生效；本群转为只读存档。`
                        : `团队已由用户解散（${dissolvedAt}）。leader 会话的写工具硬约束已解除；本群转为只读存档。`,
                });
                return {
                    report: [
                        `团队「${fresh.name}」已解散（${dissolvedAt}）。`,
                        otherActive
                            ? '本会话仍有其他活跃团队（writeLock=true），写工具硬约束保持生效（edit/write/apply_patch 仍禁用）。'
                            : 'leader 会话写工具硬约束已解除（edit/write/apply_patch 恢复可用）。',
                        '团队记录转为只读存档，群聊面板仍可查看历史；本会话可以再建新队。',
                    ].join('\n'),
                    stillLocked: otherActive,
                };
            });
            if (result.stillLocked !== true) {
                // F-22：按 canonical 归一收齐该队长的全部写锁条目（续命前后新旧 key 并存也一并释放）。
                const { matched } = collectWriteLockEntries(captain.id);
                disposeWriteLockEntries(matched);
            }
            return { report: result.report };
        },
    });

    add({
        name: 'devteam_hire',
        description: '往团队里加一个角色成员（不立即创建子会话，首次派单时才创建）。',
        parameters: {
            name: { type: 'string', required: true, description: '成员名' },
            role: { type: 'string', required: true, description: '角色（内置 id 或任意名称）' },
            provider: { type: 'string', description: '可选供应商 id（如 minimax-cn）；省略时若 model 已指定会先反查包含该模型的供应商，查不到再继承 leader' },
            model: { type: 'string', description: '可选模型 id；省略继承 leader 当前模型' },
            reasoningEffort: { type: 'string', description: '可选推理力度' },
        },
        output: { schema: OUTPUT_SCHEMA, render: outputText },
        async execute(args, exec) {
            const captain = requireCaptain(exec, 'devteam_hire');
            const workspace = workspaceOf(captain);
            const current = await findActiveTeamByCaptain(workspace, captain);
            if (current === undefined)
                throw new Error('本会话还没有团队：先 devteam_create_team 建队');
            const result = await hireMemberFromPanel(ctx, { stateDir, maxMembers }, {
                workspace,
                teamId: current.id,
                name: args.name,
                role: args.role,
                provider: args.provider,
                model: args.model,
                reasoningEffort: args.reasoningEffort,
            });
            return toolReceipt(result);
        },
    });

    add({
        name: 'devteam_pull',
        description: '把一个已打开的会话拉入群聊团队当成员。mode=join（默认）：挪用会话本体——不复制、不分叉，该会话继续自己的工作，同时接团队任务；mode=fork：复制进来——用宿主 fork 子会话副本入团（继承源会话到分叉点的历史），原会话不受影响继续独立工作。',
        parameters: {
            session: { type: 'string', required: true, description: '要拉入的会话 id（本宿主进程内已打开的会话）' },
            name: { type: 'string', description: '成员名（队内唯一）；省略用该会话标题' },
            role: { type: 'string', description: '角色（frontend/backend/qa/auditor/docs-writer/ui-ux/devops/dba/architect 或自定义名）；省略用通用协作者' },
            mode: { type: 'string', description: "'join'（默认，挪用会话本体）或 'fork'（复制进来，fork 一个子会话副本入团）；其他值报错" },
        },
        output: { schema: OUTPUT_SCHEMA, render: outputText },
        async execute(args, exec) {
            const captain = requireCaptain(exec, 'devteam_pull');
            const workspace = workspaceOf(captain);
            const current = await findActiveTeamByCaptain(workspace, captain);
            if (current === undefined)
                throw new Error('本会话还没有团队：先 devteam_create_team 建队');
            const sessionId = String(args.session ?? '').trim();
            if (sessionId === '')
                throw new Error('session 不能为空：填要拉入的会话 id');
            const mode = normalizePullMode(args.mode);
            const source = ctx.agents.get(sessionId);
            if (source === undefined)
                throw new Error(`会话 ${sessionId} 不在本宿主进程里（只能拉已打开/存活的会话）`);
            return withTeamMutation(workspace, stateDir, current.id, async () => {
                // F-3：已解散团队只读存档，不允许再拉人（统一走 requireTeamForPanel：404 / 409）。
                const team = requireTeamForPanel(workspace, stateDir, current.id, '拉入成员');
                if (activeMembersOf(team).length >= maxMembers)
                    throw new Error(`成员数已达上限（${maxMembers}）；先 devteam_fire 再拉人`);
                const liveId = canonicalSessionId(ctx, source.id);
                const requestedName = String(args.name ?? '').trim()
                    || String(source.session?.header?.title ?? '').trim()
                    || shortSessionId(liveId);
                if (team.members.some(entry => entry.name === requestedName && entry.status !== 'removed'))
                    throw new Error(`成员名已存在：${requestedName}（换一个 name）`);
                if (team.members.some(entry => entry.status !== 'removed'
                    && (canonicalSessionId(ctx, entry.id) === liveId || entry.forkedFrom === liveId)))
                    throw new Error('该会话已经是本队成员');
                const member = buildMemberRecord(team, mode === 'fork' ? {
                    name: requestedName,
                    role: args.role,
                    source: 'fork',
                    forkedFrom: liveId,
                } : {
                    name: requestedName,
                    role: args.role,
                    source: 'session',
                    sessionId: liveId,
                });
                team.members.push(member);
                if (mode === 'fork')
                    await forkSessionIntoTeam(ctx, team, member, source, config, runtime);
                else
                    await joinSessionIntoTeam(ctx, team, member, source);
                await writeTeam(workspace, stateDir, team);
                await appendChat(workspace, stateDir, team.id, {
                    from: 'leader',
                    kind: 'system',
                    content: mode === 'fork'
                        ? `拉入成员 ${member.name}（${member.roleTitle}，复制自会话 ${shortSessionId(liveId)}）`
                        : `拉入成员 ${member.name}（${member.roleTitle}，会话本体 ${shortSessionId(liveId)}）`,
                });
                return { report: mode === 'fork' ? [
                    `${member.name}（${member.roleTitle}）已以「复制进来」（fork）方式拉入团队「${team.name}」。`,
                    `副本子会话已创建并继承源会话 ${shortSessionId(liveId)} 到分叉点的历史；原会话不受影响，继续独立工作。`,
                    '用 devteam_dispatch 给它派单；任务会以源会话为父投递到该副本子会话。',
                ].join('\n') : [
                    `${member.name}（${member.roleTitle}）已拉入团队「${team.name}」。`,
                    `它以会话本体入团（未复制历史），会话里正在做的事照旧，团队任务书会直接投递到它的会话。`,
                    '用 devteam_dispatch 给它派单；它离线时任务保持排队。',
                ].join('\n') };
            });
        },
    });

    add({
        name: 'devteam_fire',
        description: '移除一个成员（中断其子会话；其排队任务留在队里可改派他人）。',
        parameters: {
            name: { type: 'string', required: true, description: '成员名' },
            reason: { type: 'string', description: '移除原因（记入群聊流）' },
        },
        output: { schema: OUTPUT_SCHEMA, render: outputText },
        async execute(args, exec) {
            const captain = requireCaptain(exec, 'devteam_fire');
            const workspace = workspaceOf(captain);
            const current = await findActiveTeamByCaptain(workspace, captain);
            if (current === undefined)
                throw new Error('本会话还没有团队');
            const result = await fireMemberFromPanel(ctx, { stateDir, maxMembers }, {
                workspace,
                teamId: current.id,
                name: args.name,
                reason: args.reason,
            });
            // 工具回执只留 { report }：把原 cancelledTasks/orphanedTasks 的附加信息拼进文本
            // （已取消任务编号面板 report 已写明；排队待改派任务编号在此补上）。
            const receipt = toolReceipt(result);
            const orphaned = Array.isArray(result.orphanedTasks) ? result.orphanedTasks : [];
            if (orphaned.length > 0 && !receipt.report.includes(orphaned.join('、')))
                receipt.report += `（待改派排队任务：${orphaned.join('、')}）`;
            return receipt;
        },
    });

    add({
        name: 'devteam_dispatch',
        description: '给成员派任务。总是入队；成员空闲（无进行中任务）时立即投递并置 active，忙时排队等待验收通过后自动派发。brief 要写成成员可独立执行的任务书（背景/边界/验收标准），成员看不到项目上下文。',
        parameters: {
            member: { type: 'string', required: true, description: '成员名' },
            subject: { type: 'string', required: true, description: '任务标题（一句话）' },
            brief: { type: 'string', required: true, description: '任务书正文：上下文、边界（不做什么）、验收标准（逐条可核对）' },
            upstream_summary: { type: 'string', description: '上游衔接信息（如后端接口约定、设计稿位置）；没有就省略' },
        },
        output: { schema: OUTPUT_SCHEMA, render: outputText },
        async execute(args, exec) {
            const captain = requireCaptain(exec, 'devteam_dispatch');
            const workspace = workspaceOf(captain);
            const current = await findActiveTeamByCaptain(workspace, captain);
            if (current === undefined)
                throw new Error('本会话还没有团队：先 devteam_create_team 建队');
            const result = await dispatchTaskFromPanel(ctx, { stateDir, maxMembers }, runtime, {
                workspace,
                teamId: current.id,
                member: args.member,
                subject: args.subject,
                brief: args.brief,
                upstreamSummary: args.upstream_summary,
                captain,
            });
            return toolReceipt(result);
        },
    });

    add({
        name: 'devteam_review',
        description: '验收成员汇报的任务。verdict=accepted 通过（若该成员有排队任务，队首自动派发）；verdict=revision 打回（任务回到进行中并把返工指令投递给成员）。任务状态须为 reported。',
        parameters: {
            task_id: { type: 'string', required: true, description: '任务编号（如 t3）' },
            verdict: { type: 'string', required: true, description: '"accepted"（验收通过）或 "revision"（打回返工）' },
            note: { type: 'string', description: '验收意见；打回时必写清楚改什么' },
        },
        output: { schema: OUTPUT_SCHEMA, render: outputText },
        async execute(args, exec) {
            const captain = requireCaptain(exec, 'devteam_review');
            const workspace = workspaceOf(captain);
            const current = await findActiveTeamByCaptain(workspace, captain);
            if (current === undefined)
                throw new Error('本会话还没有团队');
            const result = await reviewTaskFromPanel(ctx, { stateDir, maxMembers }, runtime, {
                workspace,
                teamId: current.id,
                taskId: args.task_id,
                verdict: args.verdict,
                note: args.note,
                captain,
            });
            return toolReceipt(result);
        },
    });

    add({
        name: 'devteam_ask',
        description: '向成员提问/补充指令（不建任务单；成员在跑就并入当前步骤，空闲就唤醒）。需要它干活请用 devteam_dispatch。',
        parameters: {
            member: { type: 'string', required: true, description: '成员名' },
            message: { type: 'string', required: true, description: '要问/要补充的内容' },
        },
        output: { schema: OUTPUT_SCHEMA, render: outputText },
        async execute(args, exec) {
            const captain = requireCaptain(exec, 'devteam_ask');
            const workspace = workspaceOf(captain);
            const current = await findActiveTeamByCaptain(workspace, captain);
            if (current === undefined)
                throw new Error('本会话还没有团队');
            return withTeamMutation(workspace, stateDir, current.id, async () => {
                const team = readTeamSync(workspace, stateDir, current.id);
                if (team === undefined)
                    throw new Error('团队记录不存在');
                const member = team.members.find(entry => entry.name === String(args.member ?? '').trim() && entry.status !== 'removed');
                if (member === undefined)
                    throw new Error(`成员不存在或已移除：${args.member}`);
                if (member.id === undefined)
                    return { report: `${member.name} 还没有子会话（从未派过单）；要给它活用 devteam_dispatch。` };
                const mode = await deliverToMemberAny(ctx, captain, member, String(args.message ?? ''), true);
                await appendChat(workspace, stateDir, team.id, {
                    from: 'leader',
                    to: member.name,
                    kind: 'direct',
                    content: String(args.message ?? ''),
                });
                return { report: mode.startsWith('offline')
                    ? `没发出去：${mode.slice('offline:'.length)}；消息已记入群聊流。`
                    : `已发给 ${member.name}（${mode === 'steer' ? '并入当前执行' : '已排队投递'}）。` };
            });
        },
    });

    add({
        name: 'devteam_say',
        description: '把面向用户的回复/公告发布到群聊面板（用户在群聊里工作，不进你的会话界面）。凡是给用户的解释、方案、结论、进度，先用本工具把要点发进群聊，再在会话里简述。',
        parameters: {
            message: { type: 'string', required: true, description: '要显示在群聊里的内容（要点式，尽量不超过 2000 字）' },
        },
        output: { schema: OUTPUT_SCHEMA, render: outputText },
        async execute(args, exec) {
            const captain = requireCaptain(exec, 'devteam_say');
            const workspace = workspaceOf(captain);
            const current = await findActiveTeamByCaptain(workspace, captain);
            if (current === undefined)
                return { report: '本会话还没有创建群聊团队（devteam_create_team），没有群聊流可发。' };
            const message = String(args.message ?? '').trim();
            if (message === '')
                return { report: '消息为空，未发布。' };
            await withTeamMutation(workspace, stateDir, current.id, async () => {
                const team = readTeamSync(workspace, stateDir, current.id);
                if (team === undefined)
                    throw new Error('团队记录不存在');
                team.updatedAt = new Date().toISOString();
                await writeTeam(workspace, stateDir, team);
                await appendChat(workspace, stateDir, team.id, { from: 'leader', kind: 'leader', content: message });
                return { report: 'ok' };
            });
            return { report: '已发布到群聊面板，用户可以直接看到。' };
        },
    });

    add({
        name: 'devteam_status',
        description: '查看团队快照：成员与各自队列、全部任务状态、待验收清单。',
        parameters: {},
        output: { schema: OUTPUT_SCHEMA, render: outputText },
        async execute(_args, exec) {
            const captain = requireCaptain(exec, 'devteam_status');
            const workspace = workspaceOf(captain);
            const team = await findActiveTeamByCaptain(workspace, captain);
            if (team === undefined) {
                const all = listTeamsSync(workspace, stateDir);
                return {
                    report: `本会话还没有团队（本工作区共有 ${all.length} 个团队：${all.map(t => t.name).join('、') || '无'}）。用 devteam_create_team 建队。`,
                };
            }
            const memberLines = activeMembersOf(team).map(member => {
                const busyTask = team.tasks.find(task => task.assignee === member.name && task.status === 'active');
                const queued = memberQueuedTasks(team, member.name).length;
                const live = member.id !== undefined && ctx.agents.get(canonicalSessionId(ctx, member.id)) !== undefined;
                const sourceTag = member.source === 'fork'
                    ? `，fork 自 ${shortSessionId(member.forkedFrom)}`
                    : member.source === 'session' ? '，会话本体' : '';
                return `- ${member.name}（${member.roleTitle}${sourceTag}${live ? '，在线' : member.id !== undefined ? '，离线' : '，未创建'}）`
                    + `进行中=${busyTask ? busyTask.id : '无'} 队列=${queued}`;
            });
            const reported = team.tasks.filter(task => task.status === 'reported');
            const taskLines = team.tasks.slice(-12).map(taskLine);
            return {
                report: [
                    `团队「${team.name}」（${team.id}）`,
                    memberLines.length > 0 ? '成员：' : '成员：无', ...memberLines,
                    taskLines.length > 0 ? '最近任务：' : '任务：无', ...taskLines,
                    reported.length > 0
                        ? `待验收：${reported.map(task => `${task.id}（${task.assignee}）`).join('、')}——用 devteam_review 验收。`
                        : '没有待验收任务。',
                ].join('\n'),
            };
        },
    });

    add({
        name: 'devteam_report',
        description: '【仅团队成员】向 leader 汇报任务结果。完成任务、受阻或需要决策时都必须调用；summary 写「逐条验收对照+关键决策」，upstream_impact 必填（接口/约定等待其他角色衔接的点，没有写"无"）。',
        parameters: {
            task_id: { type: 'string', required: true, description: '任务书编号（如 t3）' },
            summary: { type: 'string', required: true, description: '汇报正文（markdown）：逐条验收对照（含证据）、关键决策、遇到的问题' },
            changed_paths: {
                type: 'array',
                description: '改动文件路径清单',
                items: { type: 'string' },
            },
            upstream_impact: { type: 'string', required: true, description: '上下游影响：需要其他角色衔接的接口/约定/配置变化；没有就写"无"' },
            risks: { type: 'string', description: '未尽事项与风险' },
        },
        output: { schema: OUTPUT_SCHEMA, render: outputText },
        async execute(args, exec) {
            if (exec?.agent === undefined)
                throw new Error('devteam_report 只能由团队成员在子会话内调用');
            const memberAgent = exec.agent;
            const workspace = workspaceOf(memberAgent);
            const found = findTeamForMember(ctx, workspace, stateDir, memberAgent);
            if (found === undefined)
                throw new Error('你不是任何 dev-team-chat 团队的在册成员（或团队已被删除）');
            const taskId = String(args.task_id ?? '').trim();
            // F-9：跨工作区拉入的成员，团队记录在 found.workspaceRoot 下——锁、读写、群聊流都用它，
            // 不能用成员自己的 cwd（否则找不到团队 / 锁错对象）。
            const root = found.workspaceRoot;
            return withTeamMutation(root, stateDir, found.team.id, async () => {
                const team = readTeamSync(root, stateDir, found.team.id);
                if (team === undefined)
                    throw new Error('团队记录不存在');
                const liveId = canonicalSessionId(ctx, memberAgent.id);
                const member = team.members.find(entry => entry.name === found.member.name && entry.status !== 'removed'
                    && (entry.id === liveId || canonicalSessionId(ctx, entry.id) === liveId));
                if (member === undefined)
                    throw new Error('你已不在该团队的成员名单里');
                if (member.id !== liveId) {
                    // 续命自愈：把成员记录里的旧会话 id 回写成当前活 id（随本次汇报一并落盘）。
                    member.id = liveId;
                }
                const task = team.tasks.find(entry => entry.id === taskId && entry.assignee === member.name);
                if (task === undefined)
                    throw new Error(`任务不存在或不属于你：${taskId}`);
                if (task.status === 'reported')
                    return { report: `任务 ${taskId} 已在待验收状态，等待 leader 审核即可，不要重复汇报。` };
                if (task.status !== 'active')
                    throw new Error(`任务 ${taskId} 当前状态是 ${task.status}，不能汇报`);
                const summary = String(args.summary ?? '').trim();
                if (summary === '')
                    throw new Error('summary 不能为空');
                task.summary = summary;
                task.changedPaths = Array.isArray(args.changed_paths) ? args.changed_paths.map(String) : [];
                task.upstreamImpact = args.upstream_impact === undefined ? '无' : String(args.upstream_impact).trim();
                task.risks = args.risks === undefined ? '' : String(args.risks).trim();
                task.reportedAt = Date.now();
                task.status = 'reported';
                await writeTeam(root, stateDir, team);
                const reportText = [
                    `成员「${member.name}」汇报任务 ${task.id}（${task.subject}）：`,
                    `摘要：${summary}`,
                    task.changedPaths.length > 0 ? `改动：${task.changedPaths.join('、')}` : '改动：无文件改动',
                    `上下游影响：${task.upstreamImpact}`,
                    task.risks !== '' ? `风险：${task.risks}` : '',
                    `请用 devteam_review 验收（task_id="${task.id}"，verdict="accepted" 或 "revision"+note）。`,
                ].filter(line => line !== '').join('\n');
                await appendChat(root, stateDir, team.id, {
                    from: member.name,
                    to: 'leader',
                    kind: 'report',
                    content: `【${task.id}】${summary}`,
                    taskId: task.id,
                });
                const captainAgent = ctx.agents.get(team.captainSessionId);
                const delivered = captainAgent !== undefined ? steerLeader(captainAgent, reportText) : false;
                return {
                    report: `已汇报 ${task.id}，等待 leader 验收${delivered ? '' : '（leader 会话当前不在线，汇报已在群聊流中，leader 回来后会看到）'}。`,
                };
            });
        },
    });

    // 成员直聊（t11）：成员之间做执行层协调，消息写入群聊流（kind=peer）并在面板可见。
    // 只允许团队成员调用；leader 调会得到指引文案（不走 requireCaptain，避免触发队长写锁逻辑）。
    add({
        name: 'devteam_peer',
        description: '【仅团队成员】给同队队友发直聊消息（群聊留痕）：只做执行层对齐（接口字段/契约/错误码/数据格式/时序/组件归属/测试数据），不是派单；不得互派任务，不得改验收标准/边界/优先级或替队长拍板——这类事请回「这要队长定」并 devteam_report 上报。to 填队内成员名（如 frontend），content 为消息正文（≤4000 字符）。消息先写入群聊流（kind=peer），目标空闲立即送达、作业中排队到当前步骤之后、离线则写明未送达。',
        parameters: {
            to: { type: 'string', required: true, description: '收件队友的队内成员名（不带前缀，如 backend、frontend、qa）' },
            content: { type: 'string', required: true, description: '直聊内容（仅执行层协调，≤4000 字符）；不要发派单或范围/验收变更' },
        },
        output: { schema: OUTPUT_SCHEMA, render: outputText },
        async execute(args, exec) {
            if (exec?.agent === undefined)
                throw new Error('devteam_peer 只能由团队成员在子会话内调用');
            const result = await peerMessageFromMember(ctx, config, { memberAgent: exec.agent, to: args.to, content: args.content });
            return { report: result.report };
        },
    });

    return () => {
        for (const dispose of disposers) {
            try {
                dispose();
            }
            catch {
                // 注销失败不阻断其余清理。
            }
        }
    };
}

/**
 * 团队变更互斥入口：先拿团队锁，锁内重读 team.json 再变更，避免与成员汇报
 * 并发写互相覆盖。
 */
async function withTeamMutation(workspace, stateDir, teamId, mutate) {
    return withTeamLock(teamLockKey(workspace, stateDir, teamId), async () => mutate());
}
