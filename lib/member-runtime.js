/**
 * dev-team-chat 成员运行时桥：把成员的 persona/toolFilter 在子会话首次装配前
 * 生效，并在冷恢复时从 team.json 复原；同时登记成员模型路由。
 *
 * 工具过滤规则（LEADER_TOOL_NAMES / MEMBER_TOOL_NAMES / memberToolFilter）定义在本模块：
 * 装配钩子与 tools.js 共用同一份实时规则，存量团队 team.json 里 spawn 时的旧快照
 * 不再生效（重载后老成员也能用 send_message / devteam_peer）。
 *
 * 移植自 @nanmicoder/dsh-agent-teams (MIT) lib/members.js 的成员装配桥部分
 * （installMemberSelectionRuntime / withPending / ownSubagentDescriptor），
 * 原版权归 程序员阿江 (Relakkes)，本项目按 MIT 许可证复用并裁剪：
 * 去掉 fallback 路由 / 失败收口 / 模型热切换（包4 再议），保留最小契约。
 */
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { installContinuableMemberSetup } from './compat.js';
import { findTeamAnywhereSync, readTeamSync } from './state.js';

/** 成员子会话 label 前缀：dev-team:<teamId>:<memberName>。 */
export const MEMBER_LABEL_PREFIX = 'dev-team:';

/** leader 专用工具名（成员 toolFilter 全部 deny）。 */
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
/** 成员专用工具名：devteam_report 正式汇报 + devteam_peer 群聊留痕直聊。 */
export const MEMBER_TOOL_NAMES = ['devteam_report', 'devteam_peer'];

/**
 * 成员禁委派工具：subagent 与 subagent_fork 都禁（防递归委派 / 绕过深度守卫再开子代理，F-17）。
 * 原生 send_message 已放开：成员可按 list_agents 里的名字直接联系队友做执行层协调。
 */
const DEPTH_DENY_TOOLS = ['subagent', 'subagent_fork'];

/**
 * 成员工具过滤（实时计算，不读 spawn 快照）：只见成员专用工具与全局通用工具，
 * 不见 leader 工具、不见 subagent/subagent_fork，保留 send_message / list_agents 供成员直聊。
 */
export function memberToolFilter() {
    return { deny: [...LEADER_TOOL_NAMES, ...DEPTH_DENY_TOOLS] };
}

function pendingSelectionKey(parentSessionId, label) {
    return `${parentSessionId}\u0000${label}`;
}

function debugLog(tag, detail) {
    try {
        appendFileSync(join(process.env.TEMP ?? process.cwd(), 'dtc-debug.log'),
            `[${new Date().toISOString()}] ${tag} ${detail}\n`);
    }
    catch {}
}

/**
 * 读取子会话自己的 subagent/descriptor 事件（有界扫描，不复制全量日志）。
 * descriptor 形如 { mode:'continuable', label, toolFilter?, agentProvider?, agentModel? }。
 */
export function ownSubagentDescriptor(agent) {
    const session = agent.session;
    if (session === undefined)
        return undefined;
    const matches = entry => entry?.type === 'subagent/descriptor' && entry.data !== undefined
        ? entry.data
        : undefined;
    const start = Number.isSafeInteger(session.inheritedEventCount) ? session.inheritedEventCount : 0;
    const end = session.seq;
    if (typeof session.snapshotEvents === 'function' && Number.isSafeInteger(start) && Number.isSafeInteger(end)) {
        // 从新到旧找第一个 descriptor（成员只创建一次，找到即返回）。
        const batchSize = 256;
        let cursor = end;
        while (cursor > start) {
            const from = Math.max(start, cursor - batchSize);
            const events = session.snapshotEvents(from, cursor);
            for (let i = events.length - 1; i >= 0; i -= 1) {
                const found = matches(events[i]);
                if (found !== undefined)
                    return found;
            }
            cursor = from;
        }
        return undefined;
    }
    // legacy 会话日志
    let events;
    if (typeof session.ownEvents === 'function')
        events = session.ownEvents.call(session);
    else if (Array.isArray(session.events))
        events = session.events.slice(session.header?.seedLength ?? 0);
    else
        return undefined;
    for (let i = events.length - 1; i >= 0; i -= 1) {
        const found = matches(events[i]);
        if (found !== undefined)
            return found;
    }
    return undefined;
}

/**
 * 创建成员运行时桥并安装装配钩子。
 * @returns { withPending, isPendingMember } —— withPending 在 startMember 期间
 * 登记待装配成员（persona/toolFilter/路由），isPendingMember 供系统提示装配判定。
 */
export function createMemberRuntime(ctx, config) {
    const pending = new Map();
    const pendingSetup = new Map();

    const withPending = async (parentSessionId, label, selection, operation, setup) => {
        const key = pendingSelectionKey(parentSessionId, label);
        if (pending.has(key))
            throw new Error(`成员模型路由已存在待装配记录 "${label}"`);
        pending.set(key, selection);
        if (setup !== undefined)
            pendingSetup.set(key, setup);
        try {
            return await operation();
        }
        finally {
            pendingSetup.delete(key);
            pending.delete(key);
        }
    };

    const isPendingMember = agent => {
        const parent = agent?.session?.header?.parentSession;
        if (parent === undefined || pending.size === 0)
            return false;
        const descriptor = ownSubagentDescriptor(agent);
        return descriptor?.mode === 'continuable'
            && descriptor.label?.startsWith(MEMBER_LABEL_PREFIX) === true
            && pending.has(pendingSelectionKey(parent, descriptor.label));
    };

    installContinuableMemberSetup(ctx, (childCtx, child) => {
        debugLog('setup:invoke', `child=${child?.id ?? '?'}`);
        try {
            const parentSessionId = child.session.header.parentSession;
            if (parentSessionId === undefined)
                return () => undefined;
            const descriptor = ownSubagentDescriptor(child);
            if (descriptor?.mode !== 'continuable' || !descriptor.label.startsWith(MEMBER_LABEL_PREFIX))
                return () => undefined;
            const identity = descriptor.label.slice(MEMBER_LABEL_PREFIX.length);
            const separator = identity.indexOf(':');
            if (separator < 1 || separator === identity.length - 1)
                return () => undefined;
            const teamId = identity.slice(0, separator);
            const memberName = identity.slice(separator + 1);
            const workspace = child.session.header.cwd ?? process.cwd();
            const stateRoot = join(workspace, config.stateDir);
            const key = pendingSelectionKey(parentSessionId, descriptor.label);

            // 团队定位：成员 cwd 优先，跨目录 fork 拉人时兜底扫全局登记。
            const located = findTeamAnywhereSync(workspace, config.stateDir, teamId);
            const teamRoot = located?.root ?? workspace;

            // 冷恢复：pending 已清空时从团队记录复原同一个人设与工具过滤。
            // fork 拉入成员的 parentSession 是源会话而不是队长，所以只按
            // child.id + 成员名匹配，不再要求 parentSession === captainSessionId。
            const savedTeam = pendingSetup.has(key) ? undefined : located?.team;
            const savedMember = savedTeam !== undefined
                ? savedTeam.members.find(member => member.id === child.id && member.name === memberName)
                : undefined;
            const setup = pendingSetup.get(key) ?? savedMember?.runtimeSetup;
            if (setup === undefined) {
                // 没有 setup 的 continuable 子会话不是本插件的成员（或记录损坏）。
                // 拒绝首次请求，防止把一个应受控的成员裸跑在默认模型上。
                throw new Error(`dev-team-chat: 成员 "${memberName}" 的运行时 setup 缺失，拒绝无约束恢复`);
            }

            // 首次请求前生效：工具过滤 + 人设段落（顺序沿用 host 的 persona 前缀槽位）。
            // 工具过滤实时取 memberToolFilter()，不用 setup.toolFilter 快照——存量团队的
            // runtimeSetup 是旧版 spawn 时固化的（曾 deny send_message），重载后必须即时生效。
            const stopFilter = childCtx.tools.restrict(memberToolFilter());
            let disposeSetup = () => undefined;
            try {
                const stopPersona = childCtx.systemPrompt.section({
                    name: 'deployment:persona-prefix',
                    order: childCtx.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX'),
                    text: setup.persona,
                });
                disposeSetup = () => { stopPersona(); stopFilter(); };
            }
            catch (error) {
                stopFilter();
                throw error;
            }

            // 步级准入守卫：团队还在、成员没被移除（不比对队长——fork 成员
            // 的树父是源会话），否则拒绝本步请求。
            const disposeAdmission = childCtx.on('agent/pre-step', async (payload, next) => {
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
                    debugLog('guard:throw', error?.stack ?? String(error));
                    throw error;
                }
            });

            return () => {
                disposeSetup();
                disposeAdmission();
            };
        }
        catch (error) {
            debugLog('setup:throw', error?.stack ?? String(error));
            throw error;
        }
    });

    return { withPending, isPendingMember };
}
