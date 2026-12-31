/**
 * dev-team-chat 团队记录存储：team.json（成员 + 任务队列）与 chat.jsonl（群聊流）。
 *
 * 目录布局：<workspace>/<stateDir>/<teamId>/team.json + chat.jsonl。
 * teamId 是成员子会话 label（dev-team:<teamId>:<memberName>）与 web 路由的
 * 稳定标识；写入全部走 withLock + 原子替换（见 storage.js）。
 */
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { atomicWriteText, ensureParentDir, isZeroFilledContent, readJsonLines, sanitizeKey, withLock, appendJsonLine } from './storage.js';

const nativeRealpath = realpathSync.native ?? realpathSync;

/**
 * 工作区根目录的规范形式（锁 key / 白名单比对统一口径）：
 * realpath 展开符号链接与 8.3 短路径，失败回退 path.resolve；Windows 下统一小写；
 * 去掉末尾路径分隔符（盘符根如 c:\ 保留）。
 */
export function canonicalWorkspaceRoot(workspaceRoot) {
    const input = String(workspaceRoot ?? '').trim();
    let resolved;
    try {
        resolved = nativeRealpath(input === '' ? '.' : input);
    }
    catch {
        resolved = resolve(input === '' ? '.' : input);
    }
    let out = process.platform === 'win32' ? resolved.toLowerCase() : resolved;
    if (out.length > 1 && /[\\/]$/.test(out) && !/^[a-zA-Z]:[\\/]$/.test(out))
        out = out.replace(/[\\/]+$/, '');
    return out;
}

/** stateDir 的归一键（相对路径统一成 POSIX 风格、去尾斜杠；Windows 下小写）。 */
export function canonicalStateDir(stateDir) {
    let out = String(stateDir ?? '').trim().replace(/\\/g, '/').replace(/\/+/g, '/');
    while (out.startsWith('./'))
        out = out.slice(2);
    if (out.length > 1 && out.endsWith('/'))
        out = out.replace(/\/+$/, '');
    return process.platform === 'win32' ? out.toLowerCase() : out;
}

/** 任务状态机：queued(排队) → active(进行中) → reported(已汇报待验收)
 *  → done(验收通过) ；reported → active(要求返工，回到进行中)。
 *  cancelled 仅用于队长撤单。 */
export const TASK_STATUSES = ['queued', 'active', 'reported', 'done', 'cancelled'];

/** 成员占用（进行中）状态集合：派单空闲判定用它。 */
export const OCCUPYING_STATUSES = new Set(['active']);

export function teamRoot(workspaceRoot, stateDir) {
    return join(workspaceRoot, stateDir);
}

export function teamDir(workspaceRoot, stateDir, teamId) {
    return join(teamRoot(workspaceRoot, stateDir), sanitizeKey(teamId));
}

function teamFile(workspaceRoot, stateDir, teamId) {
    return join(teamDir(workspaceRoot, stateDir, teamId), 'team.json');
}

function chatFile(workspaceRoot, stateDir, teamId) {
    return join(teamDir(workspaceRoot, stateDir, teamId), 'chat.jsonl');
}

/** 团队互斥锁 scope（同进程内串行化 team.json 变更）。 */
export function teamLockKey(workspaceRoot, stateDir, teamId) {
    return `team:${canonicalWorkspaceRoot(workspaceRoot)}:${canonicalStateDir(stateDir)}:${sanitizeKey(teamId)}`;
}

/** 队长会话互斥锁 scope：同一会话的工具调用串行，避免并发建队/派单。 */
export function captainLockKey(workspaceRoot, stateDir, captainSessionId) {
    return `captain:${canonicalWorkspaceRoot(workspaceRoot)}:${canonicalStateDir(stateDir)}:${captainSessionId}`;
}

/**
 * 新建团队记录。成员 id 在首次派单时才分配（懒生成子会话，
 * 建队/雇人不触发模型调用）。
 */
export function createTeamRecord({ name, description, captainSessionId, now = Date.now() }) {
    return {
        version: 1,
        id: sanitizeKey(name),
        name,
        description: String(description ?? ''),
        captainSessionId,
        createdAt: now,
        updatedAt: now,
        members: [],
        tasks: [],
        taskSeq: 0,
    };
}

/** 同步读团队（成员装配的冷恢复路径必须同步）。 */
export function readTeamSync(workspaceRoot, stateDir, teamId) {
    const file = teamFile(workspaceRoot, stateDir, teamId);
    let raw;
    try {
        raw = readFileSync(file, 'utf8');
    }
    catch {
        return undefined;
    }
    if (isZeroFilledContent(raw))
        return undefined;
    try {
        const team = JSON.parse(raw);
        return typeof team?.id === 'string' ? team : undefined;
    }
    catch {
        return undefined;
    }
}

/** 异步读团队。 */
export async function readTeam(workspaceRoot, stateDir, teamId) {
    return readTeamSync(workspaceRoot, stateDir, teamId);
}

/** 原子写团队并刷新 updatedAt。调用方必须持有 teamLockKey 或 captainLockKey。 */
export async function writeTeam(workspaceRoot, stateDir, team) {
    team.updatedAt = Date.now();
    await atomicWriteText(teamFile(workspaceRoot, stateDir, team.id), `${JSON.stringify(team, null, 2)}\n`);
}

/** 确保团队目录存在（建队时调用）。 */
export async function ensureTeamDir(workspaceRoot, stateDir, teamId) {
    await mkdir(teamDir(workspaceRoot, stateDir, teamId), { recursive: true });
}

/** 列出工作区下全部团队（同步扫目录，web 快照用）。 */
export function listTeamsSync(workspaceRoot, stateDir) {
    const root = teamRoot(workspaceRoot, stateDir);
    let entries;
    try {
        entries = readdirSync(root, { withFileTypes: true });
    }
    catch {
        return [];
    }
    const teams = [];
    for (const entry of entries) {
        if (!entry.isDirectory())
            continue;
        const team = readTeamSync(workspaceRoot, stateDir, entry.name);
        if (team !== undefined)
            teams.push(team);
    }
    return teams;
}

/** 按队长会话 id 找团队（同步扫描；工具调用入口用）。 */
export function findTeamByCaptainSync(workspaceRoot, stateDir, captainSessionId) {
    for (const team of listTeamsSync(workspaceRoot, stateDir)) {
        if (team.captainSessionId === captainSessionId)
            return team;
    }
    return undefined;
}

/** 按成员子会话 id 找团队（成员汇报路径用）。
 *  fork 拉入的成员可能工作在与队长不同的 cwd，先试当前工作区，
 *  再兜底扫全局登记的其他工作区（跨目录拉人后汇报仍能归队）。 */
export function findTeamByMemberSync(workspaceRoot, stateDir, memberSessionId) {
    const roots = [workspaceRoot, ...listRegistryWorkspacesSync().filter(entry => entry !== workspaceRoot)];
    for (const root of roots) {
        for (const team of listTeamsSync(root, stateDir)) {
            const member = team.members.find(entry => entry.id === memberSessionId
                && entry.status !== 'removed');
            if (member !== undefined)
                return { team, member, root };
        }
    }
    return undefined;
}

/** 按 teamId 找团队：先当前工作区，再全局登记兜底（fork 拉人跨 cwd 场景）。 */
export function findTeamAnywhereSync(workspaceRoot, stateDir, teamId) {
    const local = readTeamSync(workspaceRoot, stateDir, teamId);
    if (local !== undefined)
        return { team: local, root: workspaceRoot };
    for (const root of listRegistryWorkspacesSync()) {
        if (root === workspaceRoot)
            continue;
        const team = readTeamSync(root, stateDir, teamId);
        if (team !== undefined)
            return { team, root };
    }
    return undefined;
}

export function nextTaskId(team) {
    team.taskSeq += 1;
    return `t${team.taskSeq}`;
}

export function createTaskRecord({ id, subject, brief, assignee, upstreamSummary, now = Date.now() }) {
    return {
        id,
        subject,
        brief,
        assignee,
        status: 'queued',
        upstreamSummary: String(upstreamSummary ?? ''),
        summary: '',
        changedPaths: [],
        upstreamImpact: '',
        risks: '',
        reviewNote: '',
        revisionCount: 0,
        createdAt: now,
        dispatchedAt: undefined,
        reportedAt: undefined,
        closedAt: undefined,
    };
}

/** 成员是否有正在进行的任务（占用判定；reported 之后即为空闲）。 */
export function memberIsBusy(team, memberName) {
    return team.tasks.some(task => task.assignee === memberName && OCCUPYING_STATUSES.has(task.status));
}

/** 成员的排队任务（FIFO 顺序，不含进行中）。 */
export function memberQueuedTasks(team, memberName) {
    return team.tasks.filter(task => task.assignee === memberName && task.status === 'queued');
}

/** 成员下一个待派任务（队首）。 */
export function memberNextQueuedTask(team, memberName) {
    return memberQueuedTasks(team, memberName)[0];
}

/** 追加一条群聊流记录（聊天室展示与导出）。 */
export async function appendChat(workspaceRoot, stateDir, teamId, entry) {
    const message = {
        id: randomUUID(),
        from: String(entry.from ?? 'system'),
        to: String(entry.to ?? 'room'),
        kind: String(entry.kind ?? 'system'),
        content: String(entry.content ?? ''),
        ts: Date.now(),
        ...(entry.taskId !== undefined ? { taskId: String(entry.taskId) } : {}),
    };
    await withLock(`chat:${canonicalWorkspaceRoot(workspaceRoot)}:${canonicalStateDir(stateDir)}:${sanitizeKey(teamId)}`, async () => {
        await appendJsonLine(chatFile(workspaceRoot, stateDir, teamId), message);
    });
    return message;
}

/** 读取群聊流尾部 limit 条。 */
export async function readChatTail(workspaceRoot, stateDir, teamId, limit = 100) {
    const records = await readJsonLines(chatFile(workspaceRoot, stateDir, teamId));
    return records.slice(Math.max(0, records.length - limit));
}

/** 团队快照（web 路由 / devteam_status 用）：剥掉 runtimeSetup 等重字段。
 *  群聊流由调用方用 readChatTail 单独取。 */
export function teamSnapshot(team) {
    return {
        id: team.id,
        name: team.name,
        description: team.description,
        captainSessionId: team.captainSessionId,
        createdAt: team.createdAt,
        updatedAt: team.updatedAt,
        // 解散时间：历史团队回看用（undefined 时 JSON 序列化自动省略 = 活跃团队）。
        dissolvedAt: team.dissolvedAt,
        members: team.members.map(member => ({
            name: member.name,
            role: member.role,
            roleTitle: member.roleTitle,
            status: member.status,
            source: member.source ?? 'spawn',
            forkedFrom: member.forkedFrom,
            treeParent: member.treeParent,
            provider: member.provider,
            model: member.model,
            reasoningEffort: member.reasoningEffort,
            childSessionId: member.id,
            lastError: member.lastError,
        })),
        // 任务快照：除列表展示字段外，一并带上任务书正文、汇报/验收详情与返工计数，
        // 供群聊面板渲染富媒体汇报卡、行内验收与战报导出（旧记录缺字段时给安全默认值）。
        tasks: team.tasks.map(task => ({
            id: task.id,
            subject: task.subject,
            assignee: task.assignee,
            status: task.status,
            summary: task.summary,
            createdAt: task.createdAt,
            reportedAt: task.reportedAt,
            closedAt: task.closedAt,
            brief: task.brief ?? '',
            upstreamSummary: task.upstreamSummary ?? '',
            changedPaths: Array.isArray(task.changedPaths) ? task.changedPaths : [],
            upstreamImpact: task.upstreamImpact ?? '',
            risks: task.risks ?? '',
            reviewNote: task.reviewNote ?? '',
            revisionCount: task.revisionCount ?? 0,
            dispatchedAt: task.dispatchedAt,
        })),
    };
}

// ---- 全局工作区登记（群聊 UI 跨工作区发现团队用） ----
// 登记文件在用户目录而不是工作区里：<home>/.dsh/dev-team-chat/workspaces.json。

function registryFile() {
    return join(homedir(), '.dsh', 'dev-team-chat', 'workspaces.json');
}

function listRegistryEntriesSync() {
    try {
        const parsed = JSON.parse(readFileSync(registryFile(), 'utf8'));
        return Array.isArray(parsed?.workspaces)
            ? parsed.workspaces.filter(entry => typeof entry === 'string' && entry !== '')
            : [];
    }
    catch {
        return [];
    }
}

/** 建队时登记工作区绝对路径（幂等）。 */
export async function registerWorkspaceInRegistry(workspaceRoot) {
    const canonical = canonicalWorkspaceRoot(workspaceRoot);
    await withLock('registry:workspaces', async () => {
        const entries = listRegistryEntriesSync();
        if (!entries.some(entry => canonicalWorkspaceRoot(entry) === canonical))
            entries.push(workspaceRoot);
        const file = registryFile();
        await ensureParentDir(file);
        await atomicWriteText(file, `${JSON.stringify({ workspaces: entries }, null, 2)}\n`);
    });
}

/** 当前登记且仍存在的工作区列表。 */
export function listRegistryWorkspacesSync() {
    return listRegistryEntriesSync().filter(entry => existsSync(entry));
}
