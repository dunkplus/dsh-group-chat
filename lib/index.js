/**
 * dsh-group-chat for DeepSeek Harness — 包2 host 装配入口。
 *
 * 群聊式多角色开发团队插件：leader = 任意现有会话（挂 devteam_* 工具后即成为
 * 队长），成员 = continuable 子会话（persona/toolFilter 经成员运行时桥注入，
 * 状态落盘 <workspace>/<stateDir>/<teamId>/）。
 *
 * 包0（底座/路由）+ 包1（角色库/协议文本）+ 包2（成员管理/任务队列/工具闭环）
 * 在此装配；群聊 UI（花名册侧栏 + 气泡流 + 发送框）在包3/4。
 *
 * 模块入口：集中注册 devteam_* 工具、面板 HTTP 路由与成员运行时装配钩子，
 * 把团队状态、任务队列与群聊流的读写编排成宿主可直接调用的接口。
 */
import z from '@deepseek-ai/schemastery';
import { authenticatedWebRoutes, writeJsonWithEtag, readJsonRequest, RequestBodyError } from './web-routes.js';
import { withLock as withTeamLock, sanitizeKey } from './storage.js';
import {
    alignTeamModelFromPanel,
    askMemberFromPanel,
    buildMemberRecord,
    cancelTaskFromPanel,
    createTeamFromPanel,
    deleteTeamFromPanel,
    dispatchTaskFromPanel,
    fireMemberFromPanel,
    forkSessionIntoTeam,
    hireMemberFromPanel,
    joinSessionIntoTeam,
    normalizePullMode,
    PanelError,
    registerTeamTools,
    reviewTaskFromPanel,
    sendPanelMessage,
} from './tools.js';
import { generateTeamReport } from './export.js';
import { PreviewError, readFileDiff, readFilePreview } from './preview.js';
import { createMemberRuntime } from './member-runtime.js';
import { canonicalSessionId, shortSessionId, steerAgentText } from './compat.js';
import { listRoleIds } from './roles.js';
import { buildLeaderSection } from './persona.js';
import {
    appendChat,
    canonicalWorkspaceRoot,
    listRegistryWorkspacesSync,
    listTeamsSync,
    memberIsBusy,
    readChatTail,
    readTeamSync,
    teamLockKey,
    teamSnapshot,
    writeTeam,
} from './state.js';

export const name = 'dsh-group-chat';

/** Cordis 服务依赖：没声明 inject 的服务属性读不到（会抛 without inject）。 */
export const inject = ['tools', 'llm', 'subagents', 'systemPrompt', 'agents', 'webServer'];

export const Config = z.object({
    /** 团队状态根目录名（相对会话工作区）：<workspace>/<stateDir>/<teamId>/。 */
    stateDir: z.string().default('.dev-team'),
    /** 单队成员上限（建队 roster 与 devteam_hire 共用）。 */
    maxMembers: z.number().default(8),
});

/** 路由层 HTTP 错误：携带状态码（400 缺参 / 404 不存在），由统一错误出口映射为响应状态。 */
class RouteError extends Error {
    constructor(status, message) {
        super(message);
        this.name = 'RouteError';
        this.status = status;
    }
}

export function apply(ctx, config) {
    const stateDir = config?.stateDir ?? '.dev-team';
    const maxMembers = config?.maxMembers ?? 8;
    const version = '0.5.0';
    const pluginConfig = { stateDir, maxMembers, memberProvider: 'spawn' };

    // ---- 成员运行时桥（persona/toolFilter 注入 + 冷恢复） ----
    const runtime = createMemberRuntime(ctx, pluginConfig);

    // ---- leader 协议系统提示（任意会话都可能建队成为 leader） ----
    try {
        const stopPrompt = ctx.systemPrompt.section({
            name: 'dev-team-chat:leader-protocol',
            order: 117,
            text: buildLeaderSection({ roleIds: listRoleIds() }),
        });
        ctx.effect(() => stopPrompt, 'dev-team-chat: leader 协议段落');
    }
    catch (error) {
        ctx.logger?.warn?.(`dev-team-chat: leader 协议段落装配失败: ${String(error)}`);
    }

    // ---- devteam_* 工具集 ----
    const disposeTools = registerTeamTools(ctx, pluginConfig, runtime);
    ctx.effect(() => disposeTools, 'dev-team-chat: 工具集');

    // ---- web 路由（包3 群聊 UI 的数据源） ----
    // webServer 可能在本插件挂载之后才绑定（并发激活），headless 档案则根本没有。
    const WEB_SERVER_KEYS = ['webServer', 'httpServer'];
    let webRegistered = false;
    const registerWebSurface = () => {
        if (webRegistered)
            return;
        const rawWebServer = WEB_SERVER_KEYS
            .map(key => {
            try {
                return ctx.get(key);
            }
            catch {
                // headless 档案 / 服务未挂载：读不到就跳过
                return undefined;
            }
        })
            .find(value => value !== undefined);
        if (rawWebServer === undefined)
            return;
        const webServer = authenticatedWebRoutes(rawWebServer, () => ctx.get('connection'), (error, req) => {
            ctx.logger?.warn?.(`dev-team-chat: 路由 ${req?.method ?? ''} ${req?.url ?? ''} 未捕获异常: ${error?.stack ?? error}`);
        });
        webRegistered = true;
        const registerRoute = (route) => {
            // ctx.effect 注册并持有注销函数：插件停用 / HMR / 服务坍塌都会拆除路由，
            // 避免 duplicate exact route 坑（api-cost-widget 的教训）。
            ctx.effect(() => webServer.register(route), `dev-team-chat: route ${route.path}`);
        };
        // ---- 服务端工作区白名单（F-1）----
        // 只允许「本宿主活会话 cwd ∪ 全局登记工作区 ∪ 宿主进程 cwd」；请求带来的 workspace
        // 经 realpath / 大小写归一后必须命中其一，否则 403。所有带 workspace 的路由都走这里。
        const canonicalPath = (input) => {
            try {
                return canonicalWorkspaceRoot(input);
            }
            catch {
                return String(input ?? '');
            }
        };
        const allowedWorkspaceSet = () => {
            const set = new Set();
            set.add(canonicalPath(process.cwd()));
            try {
                for (const agent of ctx.agents.list()) {
                    const cwd = agent?.session?.header?.cwd;
                    if (typeof cwd === 'string' && cwd.trim() !== '')
                        set.add(canonicalPath(cwd));
                }
            }
            catch {
                // 会话清单不可用：退回只按登记工作区校验。
            }
            for (const entry of listRegistryWorkspacesSync())
                set.add(canonicalPath(entry));
            return set;
        };
        /** 校验并归一请求工作区：缺省 → 进程 cwd；未命中白名单抛 403。 */
        const resolveAllowedWorkspace = (rawInput) => {
            const raw = typeof rawInput === 'string' ? rawInput.trim() : '';
            if (raw === '')
                return canonicalPath(process.cwd());
            const canonical = canonicalPath(raw);
            if (!allowedWorkspaceSet().has(canonical))
                throw new RouteError(403, '工作区未授权：只能访问本宿主在线会话的工作区或已登记的工作区');
            return canonical;
        };
        const resolveWorkspace = (url) => {
            let workspace = '';
            try {
                workspace = new URL(url, 'http://localhost').searchParams.get('workspace') ?? '';
            }
            catch {
                workspace = '';
            }
            return resolveAllowedWorkspace(workspace);
        };
        const withOnline = (team) => ({
            ...teamSnapshot(team),
            captainOnline: ctx.agents.get(team.captainSessionId) !== undefined,
        });
        /** 写 JSON 响应：200 走 ETag/304 逻辑，其余状态码直接写。 */
        const sendJson = (req, res, status, payload) => {
            if (status === 200) {
                writeJsonWithEtag(req, res, JSON.stringify(payload));
                return;
            }
            res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify(payload));
        };
        /** 错误 → HTTP 状态码：PanelError / PreviewError / RouteError / RequestBodyError 自带 status，其余 500。 */
        const errorStatus = (error) => {
            if (error instanceof PanelError || error instanceof PreviewError || error instanceof RouteError || error instanceof RequestBodyError)
                return error.status;
            const status = Number(error?.status);
            return Number.isInteger(status) && status >= 400 && status <= 599 ? status : 500;
        };
        /** 统一错误出口（F-15）：4xx 回安全业务文案；5xx 只回通用文案 + 错误码，细节写日志。 */
        const respondError = (req, res, error) => {
            const status = errorStatus(error);
            if (status >= 500) {
                ctx.logger?.warn?.(`dev-team-chat: ${req?.method ?? ''} ${req?.url ?? ''} 处理失败: ${error?.stack ?? error}`);
                sendJson(req, res, status, { error: 'internal error', code: 'internal_error' });
                return;
            }
            const payload = { error: String(error?.message ?? error) };
            // 业务错误可携带机器可读错误码（如 team-busy），前端据此弹二次确认。
            if (typeof error?.code === 'string' && error.code !== '')
                payload.code = error.code;
            sendJson(req, res, status, payload);
        };
        /** 读取 JSON 请求体（解析失败 / 超限抛 RequestBodyError，由统一错误出口映射 400 / 413）。 */
        const readJsonBody = async (req) => {
            try {
                return await readJsonRequest(req);
            }
            catch (error) {
                if (error instanceof RequestBodyError)
                    throw error;
                throw new RequestBodyError('invalid request body', 400);
            }
        };
        /** 手写 handler 的统一兜底：任何异常 → respondError，绝不外抛（F-4）。 */
        const guarded = (handler) => async (req, res, peer) => {
            try {
                await handler(req, res, peer);
            }
            catch (error) {
                respondError(req, res, error);
            }
        };
        /**
         * POST 面板路由统一包装：读 JSON（解析失败 400）→ 解析 workspace/team（缺 team 400）→
         * 调面板操作（与 leader 工具共用同一套团队锁与状态机）→ 写 { ok: true, ...payload }。
         */
        /** 团队标识入参归一：缺省/空白返回 ''（由调用方报 400）；否则 sanitizeKey。 */
        const parseTeamId = (raw) => {
            const text = String(raw ?? '').trim();
            return text === '' ? '' : sanitizeKey(text);
        };
        const handlePanelPost = (handler) => async (req, res) => {
            let body;
            try {
                body = await readJsonBody(req);
            }
            catch (error) {
                sendJson(req, res, error instanceof RequestBodyError ? error.status : 400, { error: String(error?.message ?? error) });
                return;
            }
            try {
                const workspace = resolveAllowedWorkspace(body?.workspace);
                const teamId = parseTeamId(body?.team);
                if (teamId === '')
                    throw new RouteError(400, 'missing team');
                const payload = await handler(body, { workspace, teamId });
                sendJson(req, res, 200, { ok: true, ...payload });
            }
            catch (error) {
                respondError(req, res, error);
            }
        };
        /** GET 路由统一包装：成功写 { ok: true, ...payload }，错误按 errorStatus 映射。 */
        const handleGet = (handler) => async (req, res) => {
            try {
                const payload = await handler(req);
                sendJson(req, res, 200, { ok: true, ...payload });
            }
            catch (error) {
                respondError(req, res, error);
            }
        };
        registerRoute({
            kind: 'exact',
            path: '/plugins/dev-team-chat/state',
            methods: ['GET', 'HEAD'],
            handler: guarded(async (req, res) => {
                const workspace = resolveWorkspace(req.url);
                const teams = listTeamsSync(workspace, stateDir);
                // 跨工作区：当前工作区没有团队时，列出登记过的其他工作区的团队，
                // 供群聊 UI 的「工作区切换」下拉使用。
                const otherWorkspaces = listRegistryWorkspacesSync()
                    .filter(entry => canonicalPath(entry) !== canonicalPath(workspace))
                    .map(entry => ({
                    workspace: entry,
                    teams: listTeamsSync(entry, stateDir).map(withOnline),
                }))
                    .filter(entry => entry.teams.length > 0);
                writeJsonWithEtag(req, res, JSON.stringify({
                    plugin: name,
                    version,
                    stateDir,
                    workspace,
                    teams: teams.map(withOnline),
                    otherWorkspaces,
                }));
            }),
        });
        registerRoute({
            kind: 'exact',
            path: '/plugins/dev-team-chat/chat',
            methods: ['GET', 'HEAD'],
            handler: guarded(async (req, res) => {
                const url = new URL(req.url ?? '/', 'http://localhost');
                const teamId = parseTeamId(url.searchParams.get('team'));
                const workspace = resolveWorkspace(req.url);
                const limit = Math.min(Math.max(Number(url.searchParams.get('limit') ?? 120) || 120, 1), 500);
                if (teamId === '')
                    throw new RouteError(400, 'missing team');
                // F-24：不存在的团队直接 404（不再回 200 空数组）。
                const team = readTeamSync(workspace, stateDir, teamId);
                if (team === undefined)
                    throw new RouteError(404, `团队不存在：${teamId}`);
                const chat = await readChatTail(workspace, stateDir, teamId, limit);
                writeJsonWithEtag(req, res, JSON.stringify({ team: teamId, chat }));
            }),
        });
        registerRoute({
            kind: 'exact',
            path: '/plugins/dev-team-chat/roles',
            methods: ['GET', 'HEAD'],
            handler: guarded(async (req, res) => {
                // 角色库清单（建队 UI 的角色选择器用）。
                writeJsonWithEtag(req, res, JSON.stringify({ roles: listRoleIds() }));
            }),
        });
        // ---- 会话清单：拉人选择器的数据源（本宿主进程内存活的顶层会话） ----
        registerRoute({
            kind: 'exact',
            path: '/plugins/dev-team-chat/sessions',
            methods: ['GET', 'HEAD'],
            handler: guarded(async (req, res) => {
                const sessions = [];
                for (const agent of ctx.agents.list()) {
                    try {
                        const header = agent?.session?.header;
                        if (header === undefined)
                            continue;
                        // 只列顶层会话（子会话成员走「成员会话」入口，不进拉人清单）
                        if (header.origin === 'subagent')
                            continue;
                        sessions.push({
                            id: agent.id,
                            cwd: header.cwd ?? '',
                            title: header.title ?? undefined,
                            seq: agent.session.seq ?? 0,
                        });
                    }
                    catch {
                        // 正在销毁/状态异常的会话跳过
                    }
                }
                sessions.sort((a, b) => b.seq - a.seq);
                writeJsonWithEtag(req, res, JSON.stringify({ sessions }));
            }),
        });
        // ---- 拉人入群：把已打开的会话拉为团队成员。mode=join（默认）挪用会话本体；
        //      mode=fork 复制进来（fork 子会话副本入团，原会话继续独立工作）。 ----
        registerRoute({
            kind: 'exact',
            path: '/plugins/dev-team-chat/member/pull',
            method: 'POST',
            handler: guarded(async (req, res) => {
                const body = await readJsonBody(req);
                const workspace = resolveAllowedWorkspace(body?.workspace);
                const teamId = parseTeamId(body?.team);
                const sessionId = String(body?.session ?? '').trim();
                if (teamId === '' || sessionId === '')
                    throw new RouteError(400, 'missing team or session');
                let mode;
                try {
                    mode = normalizePullMode(body?.mode);
                }
                catch (error) {
                    throw new RouteError(400, String(error?.message ?? error));
                }
                const source = ctx.agents.get(canonicalSessionId(ctx, sessionId));
                if (source === undefined)
                    throw new RouteError(404, '会话不在本宿主进程里（只能拉已打开/存活的会话）');
                // F-3 / F-15：团队锁内用 requireTeamForPanel 同款校验（不存在 404、已解散 409），
                // 业务错误保留 400/404/409 语义，未预期异常统一 500 通用文案（细节写日志）。
                const result = await withTeamLock(teamLockKey(workspace, stateDir, teamId), async () => {
                    const team = readTeamSync(workspace, stateDir, teamId);
                    if (team === undefined)
                        throw new RouteError(404, `团队不存在：${teamId}`);
                    if (team.dissolvedAt !== undefined)
                        throw new RouteError(409, `团队「${team.name}」已解散，不能拉入成员`);
                    const active = team.members.filter(entry => entry.status !== 'removed');
                    if (active.length >= maxMembers)
                        throw new RouteError(409, `成员数已达上限（${maxMembers}）`);
                    const liveId = canonicalSessionId(ctx, source.id);
                    const memberName = String(body?.name ?? '').trim()
                        || String(source.session?.header?.title ?? '').trim()
                        || shortSessionId(liveId);
                    if (team.members.some(entry => entry.name === memberName && entry.status !== 'removed'))
                        throw new RouteError(409, `成员名已存在：${memberName}`);
                    if (team.members.some(entry => entry.status !== 'removed'
                        && (canonicalSessionId(ctx, entry.id) === liveId || entry.forkedFrom === liveId)))
                        throw new RouteError(409, '该会话已经是本队成员');
                    let member;
                    try {
                        member = buildMemberRecord(team, mode === 'fork' ? {
                            name: memberName,
                            role: body?.role,
                            model: body?.model,
                            reasoningEffort: body?.reasoningEffort,
                            source: 'fork',
                            forkedFrom: liveId,
                        } : {
                            name: memberName,
                            role: body?.role,
                            model: body?.model,
                            reasoningEffort: body?.reasoningEffort,
                            source: 'session',
                            sessionId: liveId,
                        });
                    }
                    catch (error) {
                        throw new RouteError(400, String(error?.message ?? error));
                    }
                    team.members.push(member);
                    try {
                        if (mode === 'fork')
                            await forkSessionIntoTeam(ctx, team, member, source, pluginConfig, runtime);
                        else
                            await joinSessionIntoTeam(ctx, team, member, source);
                    }
                    catch (error) {
                        // 目标会话离线/投递失败、fork provider 不可用等：业务冲突（409），不落成员记录。
                        throw new RouteError(409, String(error?.message ?? error));
                    }
                    await writeTeam(workspace, stateDir, team);
                    await appendChat(workspace, stateDir, team.id, {
                        from: 'leader',
                        kind: 'system',
                        content: mode === 'fork'
                            ? `拉入成员 ${member.name}（${member.roleTitle}，复制自会话 ${shortSessionId(liveId)}）`
                            : `拉入成员 ${member.name}（${member.roleTitle}，会话本体 ${shortSessionId(liveId)}）`,
                    });
                    const memberSummary = {
                        name: member.name,
                        role: member.role,
                        roleTitle: member.roleTitle,
                        source: mode === 'fork' ? 'fork' : 'session',
                        ...(mode === 'fork' ? { forkedFrom: liveId, treeParent: liveId } : {}),
                        sessionId: member.id,
                        childSessionId: member.id,
                    };
                    return {
                        ok: true,
                        member: memberSummary,
                    };
                });
                sendJson(req, res, 200, result);
            }),
        });
        // ---- 群聊发言：写入群聊流并 steer 队长会话 ----
        registerRoute({
            kind: 'exact',
            path: '/plugins/dev-team-chat/send',
            method: 'POST',
            handler: guarded(async (req, res) => {
                const body = await readJsonBody(req);
                const workspace = resolveAllowedWorkspace(body?.workspace);
                const teamId = parseTeamId(body?.team);
                const text = String(body?.text ?? '').trim();
                if (teamId === '' || text === '')
                    throw new RouteError(400, 'missing team or text');
                // F-23：存在性/解散校验、落盘与投递全部在 sendPanelMessage 的团队锁内完成，避免锁外预检竞态。
                const result = await sendPanelMessage(ctx, pluginConfig, { workspace, teamId, text });
                sendJson(req, res, 200, result);
            }),
        });
        // ---- 成员模型切换：写 team.json，下次 spawn 生效 ----
        registerRoute({
            kind: 'exact',
            path: '/plugins/dev-team-chat/member/model',
            method: 'POST',
            handler: guarded(async (req, res) => {
                const body = await readJsonBody(req);
                const workspace = resolveAllowedWorkspace(body?.workspace);
                const teamId = parseTeamId(body?.team);
                const memberName = String(body?.member ?? '').trim();
                const model = String(body?.model ?? '').trim();
                const reasoningEffort = String(body?.reasoningEffort ?? '').trim();
                if (teamId === '' || memberName === '')
                    throw new RouteError(400, 'missing team or member');
                const result = await withTeamLock(teamLockKey(workspace, stateDir, teamId), async () => {
                    const team = readTeamSync(workspace, stateDir, teamId);
                    if (team === undefined)
                        throw new RouteError(404, `团队不存在：${teamId}`);
                    // F-3：已解散团队只读存档，不能再改成员模型。
                    if (team.dissolvedAt !== undefined)
                        throw new RouteError(409, `团队「${team.name}」已解散，不能切换模型`);
                    const entry = team.members.find(item => item.name === memberName && item.status !== 'removed');
                    if (entry === undefined)
                        throw new RouteError(404, `成员不存在或已移除：${memberName}`);
                    if (memberIsBusy(team, entry.name))
                        throw new RouteError(409, '成员正在执行任务，等汇报并验收后再切换模型');
                    const provider = String(body?.provider ?? '').trim();
                    entry.provider = provider === '' ? undefined : provider;
                    entry.model = model === '' ? undefined : model;
                    entry.reasoningEffort = reasoningEffort === '' ? undefined : reasoningEffort;
                    team.updatedAt = new Date().toISOString();
                    await writeTeam(workspace, stateDir, team);
                    await appendChat(workspace, stateDir, teamId, {
                        from: 'user',
                        kind: 'user',
                        content: `（把 ${memberName} 的模型切换为 ${entry.model ?? '默认'}${entry.reasoningEffort ? ` / 思考 ${entry.reasoningEffort}` : ''}，下次派单生效）`,
                    });
                    return { ok: true, provider: entry.provider, model: entry.model, reasoningEffort: entry.reasoningEffort };
                });
                sendJson(req, res, 200, result);
            }),
        });
        // ---- 面板行内验收：verdict=accepted 通过（队首自动派发）/ revision 打回 ----
        registerRoute({
            kind: 'exact',
            path: '/plugins/dev-team-chat/task/review',
            method: 'POST',
            handler: handlePanelPost(async (body, { workspace, teamId }) => {
                const result = await reviewTaskFromPanel(ctx, pluginConfig, runtime, {
                    workspace,
                    teamId,
                    taskId: body.taskId,
                    verdict: body.verdict,
                    note: body.note,
                });
                return { report: result.report, task: result.task };
            }),
        });
        // ---- 面板派单：总是入队，成员空闲才真正投递 ----
        registerRoute({
            kind: 'exact',
            path: '/plugins/dev-team-chat/task/dispatch',
            method: 'POST',
            handler: handlePanelPost(async (body, { workspace, teamId }) => {
                const result = await dispatchTaskFromPanel(ctx, pluginConfig, runtime, {
                    workspace,
                    teamId,
                    member: body.member,
                    subject: body.subject,
                    brief: body.brief,
                    upstreamSummary: body.upstreamSummary,
                });
                // delivered/deliveryNote 供前端提示「已派发 / 已排队 / 投递失败保持排队」。
                return { report: result.report, task: result.task, delivered: result.delivered, deliveryNote: result.deliveryNote };
            }),
        });
        // ---- 面板撤单：queued / active → cancelled；active 尝试中断成员子会话 ----
        registerRoute({
            kind: 'exact',
            path: '/plugins/dev-team-chat/task/cancel',
            method: 'POST',
            handler: handlePanelPost(async (body, { workspace, teamId }) => {
                const result = await cancelTaskFromPanel(ctx, pluginConfig, {
                    workspace,
                    teamId,
                    taskId: body.taskId,
                    reason: body.reason,
                });
                return { report: result.report, task: result.task };
            }),
        });
        // ---- 面板雇人：不立即创建子会话，首次派单时才创建 ----
        registerRoute({
            kind: 'exact',
            path: '/plugins/dev-team-chat/member/hire',
            method: 'POST',
            handler: handlePanelPost(async (body, { workspace, teamId }) => {
                const result = await hireMemberFromPanel(ctx, pluginConfig, {
                    workspace,
                    teamId,
                    name: body.name,
                    role: body.role,
                    provider: body.provider,
                    model: body.model,
                    reasoningEffort: body.reasoningEffort,
                });
                return { report: result.report, member: result.member };
            }),
        });
        // ---- 面板退休：置 removed、尝试中断子会话、排队任务留队待改派 ----
        registerRoute({
            kind: 'exact',
            path: '/plugins/dev-team-chat/member/fire',
            method: 'POST',
            handler: handlePanelPost(async (body, { workspace, teamId }) => {
                const result = await fireMemberFromPanel(ctx, pluginConfig, {
                    workspace,
                    teamId,
                    name: body.name,
                    reason: body.reason,
                });
                return { report: result.report };
            }),
        });
        // ---- 面板直聊 / 催一下：语义对齐 devteam_ask，投递失败也记群聊流 ----
        registerRoute({
            kind: 'exact',
            path: '/plugins/dev-team-chat/member/ask',
            method: 'POST',
            handler: handlePanelPost(async (body, { workspace, teamId }) => {
                const result = await askMemberFromPanel(ctx, pluginConfig, {
                    workspace,
                    teamId,
                    member: body.member,
                    message: body.message,
                });
                return { mode: result.mode, report: result.report, member: result.member };
            }),
        });
        // ---- 面板模板建群：以传入的当前会话作为队长（该路由不带 team 参数，单独读 JSON） ----
        registerRoute({
            kind: 'exact',
            path: '/plugins/dev-team-chat/team/create',
            method: 'POST',
            handler: guarded(async (req, res) => {
                const body = await readJsonBody(req);
                // F-1：不再读取 body.workspace——工作区只认 captainSessionId 对应在线会话的 cwd。
                const result = await createTeamFromPanel(ctx, pluginConfig, {
                    name: body.name,
                    description: body.description,
                    roster: body.roster,
                    captainSessionId: body.captainSessionId,
                });
                sendJson(req, res, 200, { ok: true, team: result.team, report: result.report });
            }),
        });
        // ---- 面板一键对齐全队模型：作业中成员跳过，其余统一写入路由字段 ----
        registerRoute({
            kind: 'exact',
            path: '/plugins/dev-team-chat/team/model',
            method: 'POST',
            handler: handlePanelPost(async (body, { workspace, teamId }) => {
                const result = await alignTeamModelFromPanel(ctx, pluginConfig, {
                    workspace,
                    teamId,
                    provider: body.provider,
                    model: body.model,
                    reasoningEffort: body.reasoningEffort,
                });
                return { updated: result.updated, skipped: result.skipped, report: result.report };
            }),
        });
        // ---- 群聊列表管理：删除无用群聊（未解散且仍有未完成任务时须 force:true 二次确认） ----
        registerRoute({
            kind: 'exact',
            path: '/plugins/dev-team-chat/team/delete',
            method: 'POST',
            handler: handlePanelPost(async (body, { workspace, teamId }) => {
                if (typeof body.team !== 'string' || body.team.trim() === '')
                    throw new RouteError(400, 'team 必须是非空字符串');
                const result = await deleteTeamFromPanel(ctx, pluginConfig, {
                    workspace,
                    teamId,
                    force: body.force === true,
                });
                return { report: result.report, deleted: result.deleted };
            }),
        });
        // ---- 只读文件预览 / Git Diff：严格工作区边界（realpath + 大小写归一），越界 403 ----
        registerRoute({
            kind: 'exact',
            path: '/plugins/dev-team-chat/file-preview',
            methods: ['GET', 'HEAD'],
            handler: handleGet(async (req) => {
                const url = new URL(req.url ?? '/', 'http://localhost');
                const workspaceRaw = (url.searchParams.get('workspace') ?? '').trim();
                const targetPath = url.searchParams.get('path') ?? '';
                const mode = (url.searchParams.get('mode') ?? 'content').trim().toLowerCase();
                if (workspaceRaw === '' || targetPath.trim() === '')
                    throw new PreviewError(400, '缺少 workspace 或 path 参数');
                // F-1：文件预览的 workspace 也必须命中服务端工作区白名单（如 C:\Windows 直接 403）。
                const workspace = resolveAllowedWorkspace(workspaceRaw);
                if (mode !== 'content' && mode !== 'diff')
                    throw new PreviewError(400, 'mode 只能是 content 或 diff');
                if (mode === 'diff')
                    return readFileDiff(workspace, targetPath);
                return readFilePreview(workspace, targetPath);
            }),
        });
        // ---- 战报导出：Markdown（团队概览/成员完成数与返工数/任务验收摘要/最近群聊） ----
        registerRoute({
            kind: 'exact',
            path: '/plugins/dev-team-chat/export',
            methods: ['GET', 'HEAD'],
            handler: handleGet(async (req) => {
                const url = new URL(req.url ?? '/', 'http://localhost');
                const workspace = resolveWorkspace(req.url);
                const teamId = parseTeamId(url.searchParams.get('team'));
                if (teamId === '')
                    throw new RouteError(400, 'missing team');
                const team = readTeamSync(workspace, stateDir, teamId);
                if (team === undefined)
                    throw new RouteError(404, `团队不存在：${teamId}`);
                const chat = await readChatTail(workspace, stateDir, teamId, 500);
                return generateTeamReport({ team, chat, now: Date.now() });
            }),
        });
    };
    registerWebSurface();
    ctx.on('internal/service', (serviceName) => {
        if (WEB_SERVER_KEYS.includes(serviceName))
            registerWebSurface();
    });
}
