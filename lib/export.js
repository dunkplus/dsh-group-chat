/**
 * dev-team-chat 战报导出模块。
 *
 * 职责：把团队记录与群聊流渲染成 Markdown 战报，供 GET /plugins/dev-team-chat/export
 * 路由与自测脚本调用——包含「团队概览 / 成员完成数与返工数统计 / 任务清单与验收摘要 /
 * 最近群聊记录」四段；另提供安全的下载文件名。纯函数、只读，不写文件、不依赖第三方库。
 */

/** 任务状态中文标签（与 tools.js 的 taskLine 保持同一口径）。 */
const TASK_STATUS_LABEL = {
    queued: '排队中',
    active: '进行中',
    reported: '已汇报待验收',
    done: '已完成',
    cancelled: '已取消',
};

/** 成员状态中文标签。 */
function memberStatusLabel(member) {
    return member.status === 'removed' ? '已移除' : '在队';
}

/**
 * 时间戳 → `YYYY-MM-DD HH:mm`（固定按 UTC+8 渲染，不依赖宿主时区与 locale）。
 */
export function formatTimestamp(ts) {
    if (typeof ts !== 'number' || !Number.isFinite(ts))
        return '—';
    const shifted = new Date(ts + 8 * 60 * 60 * 1000);
    const iso = shifted.toISOString(); // 偏移后按 UTC 切片即东八区墙上时间
    return `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;
}

/** 把多行文本压成单行（列表/表格里不引入换行），超长截断。 */
function oneLine(text, max = 280) {
    const flat = String(text ?? '').replace(/\s+/g, ' ').trim();
    if (flat.length <= max)
        return flat;
    return `${flat.slice(0, max)}…`;
}

/** 转义 Markdown 表格单元格内容（压单行 + 全量 Markdown 转义，防竖线破坏列、防 HTML/强调注入）。 */
function cell(text) {
    return escapeMd(oneLine(text, 500));
}

/** Markdown 行内转义：反斜杠、反引号、星号、下划线、竖线、尖括号、方括号、井号。 */
function escapeMd(text) {
    return String(text ?? '').replace(/\\/g, '\\\\').replace(/([`*_|<>\[\]#])/g, '\\$1');
}

/** 单行安全文本：压空白 + 截断 + Markdown 转义（用于标题/列表/表格旁的文字）。 */
function inline(text, max = 280) {
    return escapeMd(oneLine(text, max));
}

/** 汇报正文上限：最多 20000 字符 / 200 行，防止超长内容撑爆或破坏报告结构。 */
const MAX_SUMMARY_CHARS = 20000;
const MAX_SUMMARY_LINES = 200;

/** 多行安全段落：限长截断、逐行转义（含行首列表/编号标记），保留换行结构。 */
function paragraph(text, maxChars = MAX_SUMMARY_CHARS, maxLines = MAX_SUMMARY_LINES) {
    let raw = String(text ?? '').replace(/\r\n?/g, '\n');
    if (raw.length > maxChars)
        raw = `${raw.slice(0, maxChars)}\n…（内容过长已截断）`;
    let lines = raw.split('\n');
    if (lines.length > maxLines)
        lines = [...lines.slice(0, maxLines), '…（内容过长已截断）'];
    return lines.map(line => escapeMd(line)
        .replace(/^(\s*)([-+])(?=\s)/, '$1\\$2')
        .replace(/^(\s*)(\d+)\.(?=\s)/, '$1$2\\.')).join('\n');
}

/** 行内代码安全内容：去掉反引号与换行、截断后包进单个反引号（用于路径/ID）。 */
function codeSpan(text, max = 200) {
    const clean = oneLine(String(text ?? '').replace(/`/g, "'"), max);
    return `\`${clean}\``;
}

/** 统计某成员的任务完成数、返工次数（revisionCount 之和）、进行中与排队中数量。 */
function countTaskStats(tasks, assignee) {
    let done = 0;
    let revisions = 0;
    let active = 0;
    let queued = 0;
    for (const task of tasks) {
        if (task.assignee !== assignee)
            continue;
        if (task.status === 'done')
            done += 1;
        if (task.status === 'active')
            active += 1;
        if (task.status === 'queued')
            queued += 1;
        revisions += Number(task.revisionCount) || 0;
    }
    return { done, revisions, active, queued };
}

/** 渲染「团队概览」段。 */
function renderOverview(team, members, tasks) {
    const lines = ['## 一、团队概览', ''];
    const description = String(team?.description ?? '').trim();
    if (description !== '') {
        lines.push(paragraph(description, 2000, 60), '');
    }
    const activeCount = members.filter(member => member.status !== 'removed').length;
    const counts = {};
    for (const task of tasks)
        counts[task.status] = (counts[task.status] ?? 0) + 1;
    const statusSummary = Object.entries(TASK_STATUS_LABEL)
        .map(([status, label]) => `${label} ${counts[status] ?? 0}`)
        .join(' ｜ ');
    lines.push(`- 团队名称：${inline(team?.name ?? '-', 120)}`);
    lines.push(`- 团队 ID：${codeSpan(team?.id ?? '-', 120)}`);
    lines.push(`- 队长会话：${codeSpan(team?.captainSessionId ?? '-', 120)}`);
    lines.push(`- 创建时间：${formatTimestamp(team?.createdAt)} ｜ 最近更新：${formatTimestamp(team?.updatedAt)}`);
    lines.push(`- 成员：在队 ${activeCount} 人 ｜ 历史共 ${members.length} 人`);
    lines.push(`- 任务：共 ${tasks.length} 个（${statusSummary}）`);
    if (team?.dissolvedAt !== undefined)
        lines.push(`- 团队状态：已解散（${formatTimestamp(team.dissolvedAt)}）`);
    lines.push('');
    return lines;
}

/** 渲染「成员统计」段：完成数 / 返工数。 */
function renderMemberStats(members, tasks) {
    const lines = ['## 二、成员统计（完成数 / 返工数）', ''];
    if (members.length === 0) {
        lines.push('（暂无成员）', '');
        return lines;
    }
    lines.push('| 成员 | 角色 | 状态 | 完成数 | 返工次数 | 进行中 | 排队中 |');
    lines.push('| --- | --- | --- | ---: | ---: | ---: | ---: |');
    for (const member of members) {
        const stats = countTaskStats(tasks, member.name);
        lines.push(`| ${cell(member.name)} | ${cell(member.roleTitle ?? member.role ?? '')} | ${memberStatusLabel(member)} | ${stats.done} | ${stats.revisions} | ${stats.active} | ${stats.queued} |`);
    }
    lines.push('');
    lines.push('> 「完成数」= 验收通过（done）的任务数；「返工次数」= 该成员所有任务累计被打回次数（revisionCount 之和）。');
    lines.push('');
    return lines;
}

/** 渲染单个任务的验收摘要块。 */
function renderTask(task) {
    const lines = [`### ${inline(task.id, 40)} · ${inline(task.subject, 120)}`, ''];
    const statusLabel = TASK_STATUS_LABEL[task.status] ?? task.status;
    lines.push(`- 状态：${statusLabel} ｜ 负责人：${inline(task.assignee ?? '-', 80)} ｜ 返工：${Number(task.revisionCount) || 0} 次`);
    lines.push(`- 时间：派发 ${formatTimestamp(task.dispatchedAt)} ｜ 汇报 ${formatTimestamp(task.reportedAt)} ｜ 关闭 ${formatTimestamp(task.closedAt)}`);
    if (task.upstreamSummary)
        lines.push(`- 上游衔接：${inline(task.upstreamSummary, 400)}`);
    if (task.reviewNote)
        lines.push(`- 验收意见：${inline(task.reviewNote, 600)}`);
    if (task.cancelReason)
        lines.push(`- 撤单原因：${inline(task.cancelReason, 400)}`);
    if (Array.isArray(task.changedPaths) && task.changedPaths.length > 0)
        lines.push(`- 改动文件：${task.changedPaths.slice(0, 100).map(item => codeSpan(item, 200)).join('、')}`);
    if (task.upstreamImpact)
        lines.push(`- 上下游影响：${inline(task.upstreamImpact, 400)}`);
    if (task.risks)
        lines.push(`- 未尽事项与风险：${inline(task.risks, 400)}`);
    if (task.summary) {
        lines.push('- 汇报摘要：', '');
        for (const line of paragraph(task.summary).split(/\r?\n/))
            lines.push(`  > ${line}`);
    }
    lines.push('');
    return lines;
}

/** 渲染「任务清单与验收摘要」段。 */
function renderTasks(tasks) {
    const lines = ['## 三、任务清单与验收摘要', ''];
    if (tasks.length === 0) {
        lines.push('（暂无任务）', '');
        return lines;
    }
    for (const task of tasks)
        lines.push(...renderTask(task));
    return lines;
}

/** 渲染「最近群聊记录」段。 */
function renderChat(chat, chatLimit) {
    const lines = ['## 四、最近群聊记录', ''];
    const limit = Math.max(1, Math.floor(Number(chatLimit) || 40));
    const recent = chat.slice(-limit);
    if (recent.length === 0) {
        lines.push('（暂无群聊记录）', '');
        return lines;
    }
    lines.push(`（最近 ${recent.length} 条 / 共 ${chat.length} 条）`, '');
    for (const entry of recent) {
        const time = formatTimestamp(entry.ts).slice(11);
        const route = `${inline(entry.from ?? 'system', 60)} → ${inline(entry.to ?? 'room', 60)}`;
        lines.push(`- \`${time}\` **${route}**（${inline(entry.kind ?? 'system', 30)}）：${inline(entry.content, 400)}`);
    }
    lines.push('');
    return lines;
}

/**
 * 生成 Markdown 战报正文。
 * @param {{ team: object, chat?: object[], now?: number, chatLimit?: number }} input
 */
export function buildTeamReport({ team, chat = [], now = Date.now(), chatLimit = 40 }) {
    const members = Array.isArray(team?.members) ? team.members : [];
    const tasks = Array.isArray(team?.tasks) ? team.tasks : [];
    const lines = [];
    lines.push(`# 群聊战报 · ${inline(team?.name ?? '(未命名团队)', 120)}`);
    lines.push('');
    lines.push(`> 生成时间：${formatTimestamp(now)}（UTC+8）`);
    lines.push('');
    lines.push(...renderOverview(team, members, tasks));
    lines.push(...renderMemberStats(members, tasks));
    lines.push(...renderTasks(tasks));
    lines.push(...renderChat(Array.isArray(chat) ? chat : [], chatLimit));
    lines.push('---');
    lines.push('');
    lines.push('*本战报由 dev-team-chat 群聊团队自动生成。*');
    lines.push('');
    return lines.join('\n');
}

/** 生成安全的下载文件名：只保留字母/数字/下划线/连字符，时间戳按 UTC+8。 */
export function buildReportFilename(team, now = Date.now()) {
    const raw = String(team?.id ?? team?.name ?? 'team');
    const safe = raw.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '') || 'team';
    const time = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
    const shifted = new Date(time + 8 * 60 * 60 * 1000).toISOString();
    const stamp = `${shifted.slice(0, 10).replace(/-/g, '')}-${shifted.slice(11, 19).replace(/:/g, '')}`;
    return `devteam-report-${safe}-${stamp}.md`;
}

/** 一步生成战报：返回 { filename, markdown }（对应 export 路由的响应体）。 */
export function generateTeamReport({ team, chat = [], now = Date.now(), chatLimit = 40 }) {
    return {
        filename: buildReportFilename(team, now),
        markdown: buildTeamReport({ team, chat, now, chatLimit }),
    };
}
