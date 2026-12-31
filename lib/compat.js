/**
 * dev-team-chat Harness 兼容层：子会话启动 / 消息投递 / 事件装配。
 *
 * 移植自 @nanmicoder/dsh-agent-teams (MIT) lib/harness-compat.js，原版权归
 * 程序员阿江 (Relakkes)，本项目按 MIT 许可证复用并裁剪（去掉深度守卫、
 * 停用成员守卫与模型 fallback 相关路径，保留包2 需要的最小契约）。
 * 见 LICENSE。
 */
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { createUserMessage } from '@deepseek-ai/dsh-llm';
import * as dshSession from '@deepseek-ai/dsh-session';
import * as dshSubagent from '@deepseek-ai/dsh-subagent';

/**
 * Alpha.5/rc.1 的 dsh-subagent/internal 协议符号。进程稳定 symbol，
 * 与上游 queueHostSubagentPrompt 同名同签名（packages/subagent/subagent/src/internal.ts）。
 */
const hostPromptQueue = Symbol.for('dsh.subagent.queuePrompt');
// 0.1.5 起换成带投递模式感知的 delivery 实现。
const hostPromptDeliver = Symbol.for('dsh.subagent.deliverPrompt');

/** 首个允许插件自有 source kind 的会话存储格式版本（更老的格式只认发布词表）。 */
const RELEASED_SOURCE_VOCABULARY_VERSION = 3;

/** 本插件发布的消息来源 kind（host 存储格式 >= 3 时直接使用）。 */
export const DEV_TEAM_SOURCE_KIND = 'dev-team-chat';

function boundary(runtime) {
    return runtime;
}

function unsupported(detail) {
    throw new Error(`dev-team-chat: 不支持的 Harness 子会话契约 (${detail})；请使用已验证兼容的 Harness 版本`);
}

function debugLog(tag, detail) {
    try {
        appendFileSync(join(process.env.TEMP ?? process.cwd(), 'dtc-debug.log'),
            `[${new Date().toISOString()}] ${tag} ${detail}\n`);
    }
    catch {}
}

function treeBoundary(runtime) {
    const tree = runtime;
    if (typeof tree.rootOf !== 'function' || typeof tree.prompt !== 'function')
        return undefined;
    if (typeof tree.manager?.deliverToMember !== 'function' || typeof tree.manager.dispose !== 'function'
        || !(tree.manager.resident instanceof Map))
        return unsupported('缺少 tree 投递管理器');
    return tree;
}

/** 运行中会话的存储格式版本（会话头优先于模块常量，嵌套副本可能报错版本）。 */
export function observedSessionFormatVersion(subject) {
    const version = subject?.session?.header?.version;
    return typeof version === 'number' && Number.isSafeInteger(version) && version >= 0 ? version : undefined;
}

function hostSessionFormatVersion(observed) {
    if (typeof observed === 'number' && Number.isSafeInteger(observed) && observed >= 0)
        return observed;
    const version = dshSession.SESSION_FORMAT_VERSION;
    return typeof version === 'number' && Number.isSafeInteger(version) && version >= 0 ? version : 0;
}

/**
 * 本插件消息在运行 host 上的 source：v3+ 用自有 kind，更老的存储格式退回
 * released plugin 包装（避免污染会话日志的迁移链）。
 */
export function devTeamSource(observed) {
    if (hostSessionFormatVersion(observed) >= RELEASED_SOURCE_VOCABULARY_VERSION)
        return { kind: DEV_TEAM_SOURCE_KIND };
    return { kind: 'plugin', plugin: '@dunkplus/dsh-dev-team-chat' };
}

/** 0.1.6 起启动装配改为串行 agent/created；更老的 created 事件没有 source。 */
export function onAgentReady(ctx, listener) {
    const stopCreated = ctx.on('agent/created', payload => {
        if ('source' in payload)
            listener(payload.agent, true);
        return undefined;
    });
    const stopLegacy = ctx.on('agent/session-start', ({ agent }) => listener(agent, false));
    return () => { stopCreated(); stopLegacy(); };
}

/**
 * 在子会话第一次请求前（含冷恢复）安装 setup；上游 subagents 服务提供
 * registerContinuableSetup 时直接登记，否则退回 onAgentReady 同步挂接。
 */
export function installContinuableMemberSetup(ctx, setup) {
    const runtime = boundary(ctx.subagents);
    if (typeof runtime.registerContinuableSetup === 'function') {
        debugLog('compat:path', 'registerContinuableSetup');
        runtime.registerContinuableSetup.call(ctx.subagents, (childCtx) => {
            if (childCtx.agent === undefined)
                return unsupported('legacy setup lacks child Agent');
            debugLog('compat:rcs-invoke', `agent=${childCtx.agent?.id ?? '?'}`);
            return setup(childCtx, childCtx.agent);
        });
        return;
    }
    debugLog('compat:path', 'onAgentReady fallback');
    if (treeBoundary(ctx.subagents) === undefined
        && ((typeof runtime[hostPromptQueue] !== 'function' && typeof runtime[hostPromptDeliver] !== 'function')
            || typeof runtime.sendMessage !== 'function')) {
        return unsupported('缺少 continuable setup 与现代 host 投递通道');
    }
    const installed = new WeakSet();
    const active = new Set();
    ctx.effect(() => {
        const attach = (agent, vetoable) => {
            if (installed.has(agent))
                return;
            // 必须同步执行：await 会在与首次请求的竞争中落败。
        let teardown;
        try {
            debugLog('compat:attach', `agent=${agent?.id ?? '?'} vetoable=${String(vetoable)}`);
            teardown = setup(agent.ctx, agent);
        }
        catch (error) {
            debugLog('compat:attach-throw', error?.stack ?? String(error));
            if (vetoable)
                    throw error;
                // session-start 只是通知：host 会记录异常但仍放行首条 prompt，
                // 这里显式拒绝请求装配，防止裸子会话默默执行。
                const failure = new Error(`dev-team-chat: 成员初始化失败: ${String(error)}`, { cause: error });
                ctx.logger.warn(failure.message);
                teardown = agent.ctx.on('agent/request', () => { throw failure; });
            }
            installed.add(agent);
            let disposed = false;
            const dispose = () => {
                if (disposed)
                    return;
                disposed = true;
                active.delete(dispose);
                installed.delete(agent);
                teardown();
            };
            active.add(dispose);
            try {
                agent.ctx.effect(() => dispose, 'dev-team-chat: 子会话兼容 setup');
            }
            catch (error) {
                dispose();
                throw error;
            }
        };
        const stop = onAgentReady(ctx, attach);
        const cleanup = () => {
            stop();
            for (const dispose of [...active])
                dispose();
        };
        try {
            for (const agent of ctx.agents.list())
                attach(agent, false);
        }
        catch (error) {
            cleanup();
            throw error;
        }
        return cleanup;
    }, 'dev-team-chat: 成员生命周期兼容');
}

/** 启动一个 continuable 成员子会话；0.3 走 startActivation（剥 persona/toolFilter）。 */
export async function startMember(runtime, spec) {
    const host = boundary(runtime);
    if (typeof host.startActivation === 'function') {
        const tree = treeBoundary(host);
        const { persona, toolFilter, ...request } = spec.request;
        // 0.3 的 startActivation 契约不再接受 persona/toolFilter；它们经
        // registerContinuableSetup 在子会话首次装配前生效。仍留在 request 里
        // 是为了兼容 legacy startContinuable 路径。
        void persona;
        void toolFilter;
        const activation = await Reflect.apply(host.startActivation, host, [tree !== undefined
            ? { provider: spec.provider, label: spec.label, ...request, signal: spec.signal, delivery: 'parent' }
            : { ...spec, request, delivery: 'parent' }]);
        // 后台激活的失败由成员记录/错误事件收口，这里只防未处理拒绝。
        void activation.result?.catch?.(() => undefined);
        return activation;
    }
    return host.startContinuable.call(host, spec);
}

function deliverTreePrompt(runtime, tree, parent, childId, content, source, signal, delivery) {
    const root = tree.rootOf.call(runtime, parent);
    return tree.manager.deliverToMember.call(tree.manager, root, childId, content, {
        source,
        signal,
        delivery,
        authorize: () => {
            if (tree.rootOf.call(runtime, parent) !== root)
                throw new dshSubagent.SubagentError('caller left its subagent tree', 'UNAUTHORIZED');
        },
    });
}

/** 排队投递：一条独立的新 host 轮次，保证任务 FIFO。 */
export async function queueMemberPrompt(runtime, parent, childId, content, signal) {
    const host = boundary(runtime);
    const source = devTeamSource(observedSessionFormatVersion(parent));
    const tree = treeBoundary(host);
    if (tree !== undefined)
        return deliverTreePrompt(host, tree, parent, childId, content, source, signal, 'queue');
    if (typeof host.followup === 'function')
        return host.followup.call(host, parent, childId, content, { source, signal });
    const deliver = host[hostPromptDeliver];
    if (typeof deliver === 'function')
        return deliver.call(host, parent, childId, content, source, signal, 'queue');
    const queue = host[hostPromptQueue];
    if (typeof queue !== 'function')
        return unsupported('缺少 host FIFO 投递通道');
    return queue.call(host, parent, childId, content, source, signal);
}

/**
 * 协作投递：并入最近一步（成员在跑则 join，空闲/冷则唤醒新轮次）。
 * `live` 传当前 ctx.agents.get(childId) 的结果。
 */
export async function steerMemberPrompt(runtime, parent, childId, content, signal, live) {
    const host = boundary(runtime);
    const source = devTeamSource(observedSessionFormatVersion(live ?? parent));
    const tree = treeBoundary(host);
    if (tree !== undefined)
        return deliverTreePrompt(host, tree, parent, childId, content, source, signal, 'steer');
    const deliver = host[hostPromptDeliver];
    if (typeof deliver === 'function')
        return deliver.call(host, parent, childId, content, source, signal, 'steer');
    if (typeof host.sendMessage === 'function')
        return host.sendMessage.call(host, parent, childId, content, { signal });
    if (typeof host.followup === 'function') {
        if (live === undefined)
            return queueMemberPrompt(host, parent, childId, content, signal);
        if (live.id !== childId || live.session.header.parentSession !== parent.id)
            throw new Error('invalid member steering authority');
        signal.throwIfAborted();
        const message = createUserMessage({ content, source });
        live.steer(message);
        return message.id;
    }
    return unsupported('缺少 step-boundary 消息投递通道');
}

/** 成员可被 restrict 的全局工具名集合（host 未暴露时为 undefined）。 */
export function restrictableToolNames(agent) {
    const names = agent?.ctx?.tools?.view?.call?.(agent.ctx.tools, agent.ctx)?.restrictableNames;
    return names instanceof Set ? names : undefined;
}

/**
 * 把（可能过期的）会话 id 解析成当前活会话 id：会话续命/续代后 agent.id 会变，
 * 但宿主的 agents.get 对前代 id 有容错，能解析到续命后的同一个活 agent。
 * 所有落盘的队长/成员会话 id 在比对前都先过这里，避免「重启后续命导致团队失联」。
 */
export function canonicalSessionId(ctx, id) {
    try {
        return ctx?.agents?.get?.(id)?.id ?? id;
    }
    catch {
        return id;
    }
}

/** 会话 id 的短显示（报表/群聊流里用）。 */
export function shortSessionId(id) {
    const text = String(id ?? '');
    return text.length <= 8 ? text : `${text.slice(0, 8)}…`;
}

function unknownToolNames(error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!message.includes('unknown global tool') && !message.includes('unknown inherited tool'))
        return undefined;
    const names = new Set();
    for (const match of message.matchAll(/"([^"]+)"/g))
        names.add(match[1]);
    return names.size > 0 ? names : undefined;
}

/**
 * 宽松重试：host 报告 filter 里有它不认识的名字时，从 deny 里剔除
 * relaxableDeny 允许放弃的名字再试一次（owner 策略名永不放宽）。
 */
export async function startMemberWithLenientFilter(start, filter, relaxableDeny) {
    try {
        return await start(filter);
    }
    catch (error) {
        const unknown = unknownToolNames(error);
        if (unknown === undefined)
            throw error;
        const droppable = [...unknown].filter(name => relaxableDeny.includes(name));
        if (droppable.length === 0)
            throw error;
        return await start({ ...filter, deny: filter.deny.filter(name => !droppable.includes(name)) });
    }
}

/** provider 是否支持 continuable 成员（0.3 的 'spawn' 满足）。 */
export function supportsContinuableMembers(provider) {
    return (provider !== undefined
        && (('continuable' in provider && provider.continuable === true)
            || typeof provider.prepareContinuable === 'function'));
}

/** 用 dev-team-chat 消息源 steer 一个会话（群聊 UI 发言 / 成员汇报共用）。 */
export function steerAgentText(agent, text) {
    try {
        agent.steer(createUserMessage({
            content: [{ type: 'text', text }],
            source: observedSessionFormatVersion(agent) >= 3
                ? { kind: DEV_TEAM_SOURCE_KIND }
                : { kind: 'plugin', plugin: '@dunkplus/dsh-dev-team-chat' },
        }));
        return true;
    }
    catch {
        return false;
    }
}
