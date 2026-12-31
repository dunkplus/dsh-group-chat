/**
 * 成员运行时装配：在成员子会话首次请求之前挂上人设与工具过滤，
 * 并在冷恢复时从团队记录中取回同一份配置；同时登记成员可用的模型路由。
 *
 * 工具过滤规则（LEADER_TOOL_NAMES / MEMBER_TOOL_NAMES / memberToolFilter）以本模块为唯一来源：
 * 装配钩子与 tools.js 都实时调用 memberToolFilter()，存量团队记录里旧的 toolFilter 快照
 * 不再生效（重载后的老成员同样能用 send_message / devteam_peer）。
 */
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { installContinuableMemberSetup } from './compat.js';
import { findTeamAnywhereSync, readTeamSync } from './state.js';

/** 成员子会话 label 前缀：dev-team:<teamId>:<memberName>。 */
export const MEMBER_LABEL_PREFIX = 'dev-team:';

/** leader 专用工具名：成员的工具过滤会把这些全部 deny。 */
export const LEADER_TOOL_NAMES = [
    'devteam_create_team',
    'devteam_dissolve',
    'devteam_hire',
    'devteam_fire',
    'devteam_dispatch',
    'devteam_review',
    'devteam_ask',
    'devteam_say',
    'devteam_status',
    'devteam_pull',
];

/** 成员专用工具：devteam_report（正式汇报）与 devteam_peer（群聊留痕直聊）。 */
export const MEMBER_TOOL_NAMES = ['devteam_report', 'devteam_peer'];

/** 成员一律禁用的委派类工具，防止递归开子代理绕过层级限制。 */
const DELEGATION_TOOLS = ['subagent', 'subagent_fork'];

/**
 * 成员工具过滤规则（每次实时计算，不读 spawn 快照）：
 * 只见成员专用工具与全局通用工具，不见 leader 工具与委派工具，
 * 原生 send_message / list_agents 保留给成员做执行层协调。
 */
export function memberToolFilter() {
    return { deny: [...LEADER_TOOL_NAMES, ...DELEGATION_TOOLS] };
}

/** 待装配登记表的复合键：父会话 id + 成员 label。 */
function pendingSelectionKey(parentSessionId, label) {
    return `${parentSessionId}\u0000${label}`;
}

/** 排障日志：写入临时目录，失败静默。 */
function trace(stage, detail) {
    try {
        appendFileSync(join(process.env.TEMP ?? process.cwd(), 'dtc-debug.log'),
            `[${new Date().toISOString()}] ${stage} ${detail}\n`);
    }
    catch {
        // 日志只是排障辅助，写不进去就放弃。
    }
}

const DESCRIPTOR_EVENT = 'subagent/descriptor';

/** 取一条事件里的 descriptor 数据；不是 descriptor 事件返回 undefined。 */
function descriptorOf(event) {
    if (event?.type !== DESCRIPTOR_EVENT || event.data === undefined)
        return undefined;
    return event.data;
}

/** 从事件数组尾部向前找最近一个 descriptor。 */
function lastDescriptorIn(events) {
    for (let index = events.length - 1; index >= 0; index -= 1) {
        const descriptor = descriptorOf(events[index]);
        if (descriptor !== undefined)
            return descriptor;
    }
    return undefined;
}

/**
 * 读取子会话自己产生的 subagent/descriptor 事件（不复制全量日志，只按需取分页）。
 * descriptor 形如 { mode:'continuable', label, toolFilter?, agentProvider?, agentModel? }。
 */
export function ownSubagentDescriptor(agent) {
    const session = agent.session;
    if (session === undefined)
        return undefined;
    const ownStart = Number.isSafeInteger(session.inheritedEventCount) ? session.inheritedEventCount : 0;
    const endSeq = session.seq;
    if (typeof session.snapshotEvents === 'function' && Number.isSafeInteger(endSeq)) {
        // descriptor 只会创建一次：从末尾按页往回找，命中即返回。
        const pageSize = 256;
        let upper = endSeq;
        while (upper > ownStart) {
            const lower = Math.max(ownStart, upper - pageSize);
            const found = lastDescriptorIn(session.snapshotEvents(lower, upper));
            if (found !== undefined)
                return found;
            upper = lower;
        }
        return undefined;
    }
    // 老式会话日志：优先用 ownEvents，否则从 events 里去掉继承部分。
    let ownEvents;
    if (typeof session.ownEvents === 'function')
        ownEvents = session.ownEvents.call(session);
    else if (Array.isArray(session.events))
        ownEvents = session.events.slice(session.header?.seedLength ?? 0);
    else
        return undefined;
    return lastDescriptorIn(ownEvents);
}

/**
 * 从 label 里解析团队与成员名；格式不对返回 undefined。
 * label 形态：dev-team:<teamId>:<memberName>（团队名用冒号分隔，取第一个冒号）。
 */
function parseMemberLabel(label) {
    if (!label.startsWith(MEMBER_LABEL_PREFIX))
        return undefined;
    const identity = label.slice(MEMBER_LABEL_PREFIX.length);
    const separator = identity.indexOf(':');
    if (separator < 1 || separator === identity.length - 1)
        return undefined;
    return { teamId: identity.slice(0, separator), memberName: identity.slice(separator + 1) };
}

/**
 * 创建成员运行时桥并安装装配钩子。
 * @returns { withPending, isPendingMember } —— withPending 在 startMember 期间
 * 登记待装配成员（模型路由与 setup），isPendingMember 供系统提示装配判定。
 */
export function createMemberRuntime(ctx, config) {
    /** 待装配成员表：复合键 → 模型路由选择。 */
    const pendingSelections = new Map();
    /** pending 期间暂存的 setup（persona/toolFilter），装配时优先取用。 */
    const pendingSetups = new Map();

    const withPending = async (parentSessionId, label, selection, operation, setup) => {
        const key = pendingSelectionKey(parentSessionId, label);
        if (pendingSelections.has(key))
            throw new Error(`成员模型路由已存在待装配记录 "${label}"`);
        pendingSelections.set(key, selection);
        if (setup !== undefined)
            pendingSetups.set(key, setup);
        try {
            return await operation();
        }
        finally {
            pendingSetups.delete(key);
            pendingSelections.delete(key);
        }
    };

    const isPendingMember = agent => {
        const parent = agent?.session?.header?.parentSession;
        if (parent === undefined || pendingSelections.size === 0)
            return false;
        const descriptor = ownSubagentDescriptor(agent);
        return descriptor?.mode === 'continuable'
            && descriptor.label?.startsWith(MEMBER_LABEL_PREFIX) === true
            && pendingSelections.has(pendingSelectionKey(parent, descriptor.label));
    };

    installContinuableMemberSetup(ctx, (childCtx, child) => {
        trace('setup:invoke', `child=${child?.id ?? '?'}`);
        try {
            const parentSessionId = child.session.header.parentSession;
            if (parentSessionId === undefined)
                return () => undefined;
            const descriptor = ownSubagentDescriptor(child);
            if (descriptor?.mode !== 'continuable')
                return () => undefined;
            const identity = parseMemberLabel(descriptor.label);
            if (identity === undefined)
                return () => undefined;
            const { teamId, memberName } = identity;
            const workspace = child.session.header.cwd ?? process.cwd();
            const key = pendingSelectionKey(parentSessionId, descriptor.label);

            // 团队定位：先按成员 cwd 找，跨目录 fork 拉人时兜底扫全局登记表。
            const located = findTeamAnywhereSync(workspace, config.stateDir, teamId);
            const teamRoot = located?.root ?? workspace;

            // 冷恢复：pending 已清空时从团队记录里找回同一个人设与工具过滤。
            // fork 成员的 parentSession 是源会话而非队长，所以只按 child.id + 成员名
            // 匹配，不要求 parentSession === captainSessionId。
            const savedTeam = pendingSetups.has(key) ? undefined : located?.team;
            const savedMember = savedTeam !== undefined
                ? savedTeam.members.find(member => member.id === child.id && member.name === memberName)
                : undefined;
            const setup = pendingSetups.get(key) ?? savedMember?.runtimeSetup;
            if (setup === undefined) {
                // 没有 setup 的 continuable 子会话不属于本插件（或记录损坏）：
                // 拒绝首次请求，避免应受控的成员在默认模型上裸跑。
                throw new Error(`dev-team-chat: 成员 "${memberName}" 的运行时 setup 缺失，拒绝无约束恢复`);
            }

            // 首次请求前生效：先装工具过滤，再挂人设段落（槽位沿用宿主的 persona 前缀顺序）。
            // 工具过滤实时取 memberToolFilter()，不读 setup.toolFilter 旧快照。
            const releaseTools = childCtx.tools.restrict(memberToolFilter());
            let releaseSetup = () => undefined;
            try {
                const stopPersona = childCtx.systemPrompt.section({
                    name: 'deployment:persona-prefix',
                    order: childCtx.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX'),
                    text: setup.persona,
                });
                releaseSetup = () => {
                    stopPersona();
                    releaseTools();
                };
            }
            catch (error) {
                releaseTools();
                throw error;
            }

            // 步级准入守卫：团队还在、且当前成员未被移除才放行本步请求
            // （不比对队长——fork 成员的树父是源会话）。
            const stopAdmission = childCtx.on('agent/pre-step', async (payload, next) => {
                try {
                    if (payload.agent.id !== child.id)
                        return next();
                    const team = readTeamSync(teamRoot, config.stateDir, teamId);
                    const admitted = team !== undefined
                        && team.members.some(member => member.id === child.id
                            && member.name === memberName
                            && member.status !== 'removed');
                    if (!admitted)
                        return { kind: 'reject' };
                    return next();
                }
                catch (error) {
                    trace('guard:throw', error?.stack ?? String(error));
                    throw error;
                }
            });

            return () => {
                releaseSetup();
                stopAdmission();
            };
        }
        catch (error) {
            trace('setup:throw', error?.stack ?? String(error));
            throw error;
        }
    });

    return { withPending, isPendingMember };
}
