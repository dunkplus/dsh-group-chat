/**
 * compat.js — 子会话协议适配层。
 *
 * 把不同版本宿主在「启动成员子会话、向子会话投递消息、在子会话首次请求前
 * 完成装配」这几处的接口差异收拢到统一入口，供 tools.js 与 member-runtime.js 调用。
 * 本模块不保存业务状态；每个导出只做协议转换或能力探测。
 */
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { createUserMessage } from '@deepseek-ai/dsh-llm';
import * as dshSession from '@deepseek-ai/dsh-session';
import * as dshSubagent from '@deepseek-ai/dsh-subagent';

/** 宿主内部的 FIFO 投递通道（早期版本的 symbol 协议）。 */
const QUEUE_CHANNEL = Symbol.for('dsh.subagent.queuePrompt');
/** 带投递模式参数（queue / steer）的投递通道。 */
const DELIVER_CHANNEL = Symbol.for('dsh.subagent.deliverPrompt');

/** 会话存储格式从该版本起允许插件使用自定义 source kind。 */
const CUSTOM_SOURCE_MIN_VERSION = 3;

/** 本插件写入消息 source 时使用的 kind（存储格式足够新时）。 */
const DEV_TEAM_SOURCE_KIND = 'dev-team-chat';

/** 能力缺失时抛出统一格式的错误（箭头函数形式，保持内联单行）。 */
const contractFailure = reason => { throw new Error(`dev-team-chat: 不支持的 Harness 子会话契约 (${reason})；请使用已验证兼容的 Harness 版本`); };

/** 把排障日志追加到临时目录（失败静默，绝不影响主流程）。 */
function trace(phase, info) {
    try { appendFileSync(join(process.env.TEMP ?? process.cwd(), 'dtc-debug.log'), `[${new Date().toISOString()}] ${phase} ${info}\n`); }
    catch { /* 日志只是排障辅助，写不进去就放弃。 */ } }

/** 合法的存储格式版本号（非负安全整数）。 */
function isValidVersion(value) {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0; }

/**
 * 探测子代理服务是否具备 tree 投递能力。
 * 返回服务本身表示可用；缺少相关方法时返回 undefined；声明了 tree 入口但
 * 管理器字段不完整时直接报错（避免半残接口被误用）。
 */
function treeTransportOf(service) {
    if (typeof service.rootOf !== 'function' || typeof service.prompt !== 'function') return undefined;
    const manager = service.manager;
    if (manager == null || typeof manager.deliverToMember !== 'function'
        || typeof manager.dispose !== 'function' || !(manager.resident instanceof Map))
        return contractFailure('缺少 tree 投递管理器');
    return service; }

/** 读取运行中会话自带的存储格式版本；读不到返回 undefined。 */
function observedSessionFormatVersion(subject) {
    const raw = subject?.session?.header?.version;
    return isValidVersion(raw) ? raw : undefined; }

/** 以观测到的会话版本为准，缺失时退回模块常量，再不行按 0 处理。 */
function hostFormatVersion(witness) {
    if (isValidVersion(witness)) return witness;
    const fallback = dshSession.SESSION_FORMAT_VERSION;
    return isValidVersion(fallback) ? fallback : 0; }

/**
 * 生成本插件消息的 source 描述：新存储格式直接用自有 kind；
 * 老格式退回 released plugin 包装，避免污染旧会话的迁移链。
 */
function devTeamSource(observed) {
    return hostFormatVersion(observed) >= CUSTOM_SOURCE_MIN_VERSION
        ? { kind: DEV_TEAM_SOURCE_KIND } : { kind: 'plugin', plugin: 'dsh-group-chat' }; }

/**
 * 订阅「新 Agent 就绪」事件，同时兼容两种宿主事件：
 * 新版走串行 agent/created（带 source 字段），老版走 agent/session-start 通知。
 * 返回取消订阅函数。
 */
function onAgentReady(ctx, listener) {
    const stopCreated = ctx.on('agent/created', event => {
        if ('source' in event) listener(event.agent, true);
        return undefined; });
    const stopLegacy = ctx.on('agent/session-start', frame => listener(frame.agent, false));
    return () => { stopCreated(); stopLegacy(); }; }

/**
 * 安装「成员子会话首次请求前」的装配回调。
 * 宿主提供 registerContinuableSetup 时直接登记；否则退化为监听
 * agent/created 与 agent/session-start，在首条请求竞争前同步完成装配。
 */
function installContinuableMemberSetup(ctx, setup) {
    const service = ctx.subagents;
    if (typeof service.registerContinuableSetup === 'function') {
        trace('compat:path', 'registerContinuableSetup');
        service.registerContinuableSetup(childCtx => {
            const child = childCtx.agent;
            if (child === undefined) return contractFailure('legacy setup lacks child Agent');
            trace('compat:rcs-invoke', `agent=${child?.id ?? '?'}`);
            return setup(childCtx, child); });
        return void 0; }
    trace('compat:path', 'onAgentReady fallback');
    const hasChannel = typeof service[QUEUE_CHANNEL] === 'function' || typeof service[DELIVER_CHANNEL] === 'function';
    const usable = treeTransportOf(service) !== undefined || (hasChannel && typeof service.sendMessage === 'function');
    if (!usable) return contractFailure('缺少 continuable setup 与现代 host 投递通道');

    const assembled = new WeakSet();
    const disposers = new Set();
    /** 为某个 agent 生成幂等的拆卸函数：摘除自身登记并调用 teardown。 */
    const releaseFor = (agent, teardown) => {
        let finished = false;
        const release = () => {
            if (finished) return;
            finished = true;
            disposers.delete(release);
            assembled.delete(agent);
            teardown(); };
        disposers.add(release);
        return release; };
    /** 对一个新 Agent 同步完成装配；vetoable 为 false 时把装配异常转为请求拦截。 */
    const attach = (member, vetoable) => {
        if (assembled.has(member)) return;
        // 装配必须同步完成：一旦 await，就会输给紧随其后的首次请求。
        let dismantle;
        try { trace('compat:attach', `agent=${member?.id ?? '?'} vetoable=${String(vetoable)}`);
            dismantle = setup(member.ctx, member);
        } catch (error) {
            trace('compat:attach-throw', error?.stack ?? String(error));
            if (vetoable) throw error;
            // session-start 只是通知，宿主记录异常后仍会放行首条 prompt；
            // 这里挂一个必抛错的请求拦截器，杜绝裸子会话继续执行。
            const initError = new Error(`dev-team-chat: 成员初始化失败: ${String(error)}`, { cause: error });
            ctx.logger.warn(initError.message);
            dismantle = member.ctx.on('agent/request', () => { throw initError; }); }
        assembled.add(member);
        const release = releaseFor(member, dismantle);
        try { member.ctx.effect(() => release, 'dev-team-chat: 子会话兼容 setup'); }
        catch (error) { release(); throw error; } };

    ctx.effect(() => { const unsubscribe = onAgentReady(ctx, attach);
        const disposeAll = () => {
            unsubscribe();
            for (const dispose of [...disposers]) dispose(); };
        try { for (const known of ctx.agents.list()) attach(known, false); }
        catch (error) { disposeAll(); throw error; }
        return disposeAll; }, 'dev-team-chat: 成员生命周期兼容'); }

/**
 * 启动一个 continuable 成员子会话。
 * 新版宿主走 startActivation：persona / toolFilter 由装配回调注入，这里把
 * 它们从 request 中剔除（老版 startContinuable 仍需要它们，故只在
 * startActivation 分支剥离）；激活任务的失败由成员记录/错误事件收口。
 */
async function startMember(runtime, spec) {
    if (typeof runtime.startActivation !== 'function') return runtime.startContinuable.call(runtime, spec);
    const viaTree = treeTransportOf(runtime) !== undefined;
    const { persona, toolFilter, ...request } = spec.request; void persona; void toolFilter;
    const activation = await runtime.startActivation(viaTree
        ? { provider: spec.provider, label: spec.label, ...request,
            signal: spec.signal, delivery: 'parent' }
        : { ...spec, request, delivery: 'parent' });
    // 防后台激活的 rejection 变成未处理拒绝。
    activation.result?.catch?.(() => undefined);
    return activation; }

/** 经 tree 管理器向成员投递消息（queue / steer 由 mode 指定）。 */
function deliverByTree(service, tree, parent, childId, content, source, signal, mode) {
    const anchor = tree.rootOf.call(service, parent);
    return tree.manager.deliverToMember.call(tree.manager, anchor, childId, content, {
        source, signal, delivery: mode,
        authorize: () => { // 投递前确认调用方仍在这棵树里，防止树被换根后错投。
            if (tree.rootOf.call(service, parent) !== anchor) throw new dshSubagent.SubagentError('caller left its subagent tree', 'UNAUTHORIZED');
        } }); }

/** 排队投递：新开一个独立轮次，保证任务按 FIFO 执行。 */
async function queueMemberPrompt(runtime, parent, childId, content, signal) {
    const origin = devTeamSource(observedSessionFormatVersion(parent));
    const byTree = treeTransportOf(runtime);
    if (byTree !== undefined) return deliverByTree(runtime, byTree, parent, childId, content, origin, signal, 'queue');
    if (typeof runtime.followup === 'function')
        return runtime.followup.call(runtime, parent, childId, content, { source: origin, signal });
    const deliverFn = runtime[DELIVER_CHANNEL];
    if (typeof deliverFn === 'function')
        return deliverFn.call(runtime, parent, childId, content, origin, signal, 'queue');
    const queueFn = runtime[QUEUE_CHANNEL];
    if (typeof queueFn !== 'function') return contractFailure('缺少 host FIFO 投递通道');
    return queueFn.call(runtime, parent, childId, content, origin, signal); }

/**
 * 协作投递：并入成员当前正在跑的一步；成员空闲或冷启动时唤醒新一轮。
 * live 传当前 ctx.agents.get(childId) 的结果，供无现代通道的老宿主校验归属。
 */
async function steerMemberPrompt(runtime, parent, childId, content, signal, live) {
    const origin = devTeamSource(observedSessionFormatVersion(live ?? parent));
    const byTree = treeTransportOf(runtime);
    if (byTree !== undefined) return deliverByTree(runtime, byTree, parent, childId, content, origin, signal, 'steer');
    const deliverFn = runtime[DELIVER_CHANNEL];
    if (typeof deliverFn === 'function') return deliverFn.call(runtime, parent, childId, content, origin, signal, 'steer');
    if (typeof runtime.sendMessage === 'function') return runtime.sendMessage.call(runtime, parent, childId, content, { signal });
    if (typeof runtime.followup !== 'function') return contractFailure('缺少 step-boundary 消息投递通道');
    if (live === undefined) return queueMemberPrompt(runtime, parent, childId, content, signal);
    if (live.id !== childId || live.session.header.parentSession !== parent.id) throw new Error('invalid member steering authority');
    signal.throwIfAborted(); const message = createUserMessage({ content, source: origin });
    live.steer(message); return message.id; }

/** 取成员上下文里可被 restrict 的全局工具名集合；宿主没暴露时返回 undefined。 */
function restrictableToolNames(agent) {
    const registry = agent?.ctx?.tools;
    const names = registry?.view?.call?.(registry, agent?.ctx)?.restrictableNames;
    return names instanceof Set ? names : undefined; }

/**
 * 把（可能已过期的）会话 id 解析成当前活会话 id。
 * 会话续命后 agent.id 会变化，而宿主 agents.get 对前代 id 有容错；
 * 所有落盘的队长/成员会话 id 在比对前都要先经过这里。
 */
function canonicalSessionId(ctx, id) {
    try { return ctx?.agents?.get?.(id)?.id ?? id; }
    catch { return id; } }

/** 会话 id 的短显示：前 8 个字符，超出用省略号截断。 */
function shortSessionId(id) {
    const label = String(id ?? '');
    return label.length > 8 ? `${label.slice(0, 8)}…` : label; }

/** 从宿主报错里提取它不认识的工具名；不是「未知工具」类错误时返回 undefined。 */
function collectUnknownTools(error) {
    const text = error instanceof Error ? error.message : String(error);
    const unknownKind = text.includes('unknown global tool') || text.includes('unknown inherited tool');
    if (!unknownKind) return undefined;
    const found = new Set();
    for (const match of text.matchAll(/"([^"]+)"/g)) found.add(match[1]);
    return found.size > 0 ? found : undefined; }

/**
 * 宽松重试：宿主报错称 filter 里含它不认识的工具名时，把 relaxableDeny
 * 允许放弃的名字从 deny 里剔除后再启动一次；不允许放弃的名字保持原样报错。
 */
async function startMemberWithLenientFilter(start, filter, relaxableDeny) {
    try { return await start(filter); } catch (error) {
        const unknownNames = collectUnknownTools(error);
        if (unknownNames === undefined) throw error;
        const droppable = new Set([...unknownNames].filter(name => relaxableDeny.includes(name)));
        if (droppable.size === 0) throw error;
        return await start({ ...filter, deny: filter.deny.filter(name => !droppable.has(name)) }); } }

/** 该 provider 是否能创建 continuable 成员子会话。 */
function supportsContinuableMembers(provider) {
    if (provider === undefined) return false;
    return ('continuable' in provider && provider.continuable === true)
        || typeof provider.prepareContinuable === 'function'; }

/** 以本插件消息源向某个会话 steer 一段纯文本；投递失败返回 false。 */
function steerAgentText(agent, text) {
    try { const from = observedSessionFormatVersion(agent) >= 3 ? { kind: DEV_TEAM_SOURCE_KIND } : { kind: 'plugin', plugin: 'dsh-group-chat' };
        agent.steer(createUserMessage({ content: [{ type: 'text', text }], source: from }));
        return true; }
    catch { return false; } }

export {
    DEV_TEAM_SOURCE_KIND, observedSessionFormatVersion, devTeamSource, onAgentReady,
    installContinuableMemberSetup, startMember, queueMemberPrompt, steerMemberPrompt,
    restrictableToolNames, canonicalSessionId, shortSessionId, startMemberWithLenientFilter,
    supportsContinuableMembers, steerAgentText };
