/**
 * member-runtime.js — 成员子会话的运行时装配。
 *
 * 在成员子会话首次请求之前挂上人设与工具过滤，并在冷恢复时从团队记录里
 * 取回同一份配置；同时登记成员可用的模型路由。
 *
 * 工具过滤规则以本模块为唯一来源：装配钩子与 tools.js 都实时调用 memberToolFilter()，
 * 存量团队记录里旧的 toolFilter 快照不再生效（重载后的老成员同样能用 send_message / devteam_peer）。
 */
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { installContinuableMemberSetup } from './compat.js';
import { findTeamAnywhereSync, readTeamSync } from './state.js';

/** 成员子会话 label 的固定前缀（后接 teamId 与成员名）。 */
const MEMBER_LABEL_PREFIX = 'dev-team:';

/** leader 专用工具清单：成员的工具过滤会把这些全部拒绝。 */
const LEADER_TOOL_NAMES = ['devteam_create_team', 'devteam_dissolve', 'devteam_hire', 'devteam_fire',
    'devteam_dispatch', 'devteam_review', 'devteam_ask', 'devteam_say', 'devteam_status', 'devteam_pull'];

/** 成员专用工具：devteam_report（正式汇报）与 devteam_peer（群聊留痕直聊）。 */
const MEMBER_TOOL_NAMES = ['devteam_report', 'devteam_peer'];

/** 成员一律禁用的委派类工具，防止递归开子代理绕过层级限制。 */
const DELEGATION_TOOLS = ['subagent', 'subagent_fork'];

/**
 * 成员工具过滤规则（每次实时计算，不读 spawn 快照）：
 * 只见成员专用工具与全局通用工具，不见 leader 工具与委派工具，
 * 原生 send_message / list_agents 保留给成员做执行层协调。
 */
const memberToolFilter = () => ({ deny: [...LEADER_TOOL_NAMES, ...DELEGATION_TOOLS] });

/** 待装配登记表的复合键：父会话 id + 成员 label。 */
const pendingSelectionKey = (parentSessionId, label) => `${parentSessionId}\u0000${label}`;

/** 不再需要任何清理时的占位释放函数。 */
const noopRelease = () => undefined;

/** 排障日志：写临时目录，失败静默。 */
function trace(stage, detail) {
    try { appendFileSync(join(process.env.TEMP ?? process.cwd(), 'dtc-debug.log'), `[${new Date().toISOString()}] ${stage} ${detail}\n`); }
    catch { /* 日志只是排障辅助，写不进去就放弃。 */ } }

const DESCRIPTOR_EVENT = 'subagent/descriptor';

/** 取一条事件里的 descriptor 数据；不是 descriptor 事件返回 undefined。 */
function descriptorOf(event) {
    if (event?.type !== DESCRIPTOR_EVENT || event.data === undefined) return undefined;
    return event.data; }

/** 从事件数组尾部向前找最近一个 descriptor。 */
function lastDescriptorIn(events) {
    for (let cursor = events.length - 1; cursor >= 0; cursor -= 1) {
        const found = descriptorOf(events[cursor]);
        if (found !== undefined) return found; }
    return undefined; }

/**
 * 在子会话自身事件窗口内分页检出 subagent/descriptor（不拉全量日志）。
 * 描述字段：mode（'continuable'）、label、toolFilter?、agentProvider?、agentModel?。
 */
function ownSubagentDescriptor(agent) {
    const ownSession = agent.session;
    if (ownSession === undefined) return undefined;
    const startAt = Number.isSafeInteger(ownSession.inheritedEventCount) ? ownSession.inheritedEventCount : 0;
    const endSeq = ownSession.seq;
    if (typeof ownSession.snapshotEvents === 'function' && Number.isSafeInteger(endSeq)) {
        // descriptor 只会创建一次：从末尾按页往回找，命中即返回。
        let upper = endSeq;
        while (upper > startAt) {
            const lower = Math.max(startAt, upper - 256);
            const found = lastDescriptorIn(ownSession.snapshotEvents(lower, upper));
            if (found !== undefined) return found;
            upper = lower; }
        return undefined; }
    // 老式会话日志：优先用 ownEvents，否则从 events 里去掉继承部分。
    let legacyOwn;
    if (typeof ownSession.ownEvents === 'function') legacyOwn = ownSession.ownEvents.call(ownSession);
    else if (Array.isArray(ownSession.events)) legacyOwn = ownSession.events.slice(ownSession.header?.seedLength ?? 0);
    else return undefined;
    return lastDescriptorIn(legacyOwn); }

/**
 * 从 label 里解析团队与成员名；格式不对返回 undefined。
 * label 形态：dev-team:<teamId>:<memberName>（团队名用冒号分隔，取第一个冒号）。
 */
function parseMemberLabel(label) {
    if (!label.startsWith(MEMBER_LABEL_PREFIX)) return undefined;
    const rest = label.slice(MEMBER_LABEL_PREFIX.length);
    const colon = rest.indexOf(':');
    if (colon < 1 || colon === rest.length - 1) return undefined;
    return { teamId: rest.slice(0, colon), memberName: rest.slice(colon + 1) }; }

/** 首次请求前装上工具过滤与 persona 段落；返回同时撤销两者的函数。 */
function attachPersonaAndTools(childCtx, setup) {
    // 工具过滤实时取 memberToolFilter()，不读 setup.toolFilter 旧快照。
    const undoFilter = childCtx.tools.restrict(memberToolFilter());
    try { const undoSection = childCtx.systemPrompt.section({ name: 'deployment:persona-prefix',
            order: childCtx.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX'), text: setup.persona });
        return () => { undoSection(); undoFilter(); };
    } catch (error) { undoFilter(); throw error; } }

/** 步级准入守卫：团队还在且当前成员未被移除才放行本步请求（不比对队长——fork 成员的树父是源会话）。 */
function installAdmissionGuard(childCtx, child, guardInfo) {
    const { teamRoot, teamId, memberName, stateDir } = guardInfo;
    return childCtx.on('agent/pre-step', async (payload, next) => {
        try { if (payload.agent.id !== child.id) return next();
            const team = readTeamSync(teamRoot, stateDir, teamId);
            const admitted = team !== undefined && team.members.some(member => member.id === child.id
                && member.name === memberName && member.status !== 'removed');
            return admitted ? next() : { kind: 'reject' };
        } catch (error) {
            trace('guard:throw', error?.stack ?? String(error)); throw error; } }); }

/** 成员子会话的完整装配流程（由 installContinuableMemberSetup 的回调触发）。 */
function buildMemberSetup(childCtx, child, config, pendingSetups) {
    const parentId = child.session.header.parentSession;
    if (parentId === undefined) return noopRelease;
    const ownDescriptor = ownSubagentDescriptor(child);
    if (ownDescriptor?.mode !== 'continuable') return noopRelease;
    const parsed = parseMemberLabel(ownDescriptor.label);
    if (parsed === undefined) return noopRelease;
    const teamId = parsed.teamId, memberName = parsed.memberName;
    const memberCwd = child.session.header.cwd ?? process.cwd();
    const tableKey = pendingSelectionKey(parentId, ownDescriptor.label);

    // 团队定位：先按成员 cwd 找，跨目录 fork 拉人时兜底扫全局登记表。
    const located = findTeamAnywhereSync(memberCwd, config.stateDir, teamId);
    const teamRoot = located?.root ?? memberCwd;

    // 冷恢复：pending 已清空时从团队记录里找回同一个人设与工具过滤。
    // fork 成员的 parentSession 是源会话而非队长，所以只按 child.id + 成员名
    // 匹配，不要求 parentSession === captainSessionId。
    const recordedTeam = pendingSetups.has(tableKey) ? undefined : located?.team;
    const recordedMember = recordedTeam !== undefined
        ? recordedTeam.members.find(member => member.id === child.id && member.name === memberName) : undefined;
    const setup = pendingSetups.get(tableKey) ?? recordedMember?.runtimeSetup;
    if (setup === undefined) throw new Error(`dev-team-chat: 成员 "${memberName}" 的运行时 setup 缺失，拒绝无约束恢复`);

    // 首次请求前生效：先装工具过滤，再挂人设段落（槽位沿用宿主的 persona 前缀顺序）。
    const undoSetup = attachPersonaAndTools(childCtx, setup);
    const stopAdmission = installAdmissionGuard(childCtx, child, { teamRoot, teamId, memberName, stateDir: config.stateDir });
    return () => { undoSetup(); stopAdmission(); }; }

/**
 * 构造成员运行时桥并注册装配钩子。
 * 返回的 withPending 包装 startMember 的装配窗口：登记成员模型路由与 setup；
 * 同返回对象的 isPendingMember 则给系统提示装配阶段做判定。
 */
function createMemberRuntime(ctx, config) {
    /** 待装配成员表：复合键 → 模型路由选择。 */
    const pendingSelections = new Map();
    /** pending 期间暂存的 setup（persona/toolFilter），装配时优先取用。 */
    const pendingSetups = new Map();

    const withPending = async (parentId, memberLabel, selection, operation, setup) => {
        const tableKey = pendingSelectionKey(parentId, memberLabel);
        if (pendingSelections.has(tableKey)) throw new Error(`成员模型路由已存在待装配记录 "${memberLabel}"`);
        pendingSelections.set(tableKey, selection);
        if (setup !== undefined) pendingSetups.set(tableKey, setup);
        try { return await operation(); } finally {
            pendingSetups.delete(tableKey);
            pendingSelections.delete(tableKey); } };

    const isPendingMember = subject => {
        const parent = subject?.session?.header?.parentSession;
        if (parent === undefined || pendingSelections.size === 0) return false;
        const descriptor = ownSubagentDescriptor(subject);
        if (descriptor?.mode !== 'continuable' || descriptor.label?.startsWith(MEMBER_LABEL_PREFIX) !== true) return false;
        return pendingSelections.has(pendingSelectionKey(parent, descriptor.label)); };

    installContinuableMemberSetup(ctx, (memberCtx, member) => {
        try { trace('setup:invoke', `child=${member?.id ?? '?'}`);
            return buildMemberSetup(memberCtx, member, config, pendingSetups);
        } catch (error) { trace('setup:throw', error?.stack ?? String(error)); throw error; } });

    return { withPending, isPendingMember }; }

export {
    MEMBER_LABEL_PREFIX, LEADER_TOOL_NAMES, MEMBER_TOOL_NAMES, memberToolFilter,
    ownSubagentDescriptor, createMemberRuntime };
