// 从 /state 与 /chat 快照派生状态、汇报、筛选和提及，不发请求。
import { TASK_STALL_MINUTES } from "./constants.js";
import { KIND_LABELS, senderLabel } from "./utils.js";

const CHAT_FILTERS = [
    ["", "全部"], ["assignment", "派单"], ["report", "汇报"],
    ["review", "验收"], ["direct", "直聊"], ["peer", "互聊"], ["system", "系统"],
];
const EMPTY_CHAT_FILTER = { kind: "", member: "", from: "", to: "", task: "", query: "" };
const MEMBER_ACTIVITY_LABELS = { active: "作业中", reported: "待验收", queued: "排队中", idle: "空闲" };
const MEMBER_ACTIVITY_RANK = { active: 3, reported: 2, queued: 1 };

function teamChatMetrics(members, tasks) {
    const roster = new Set(members.map((member) => member.name));
    const activities = new Map();
    const activeTasks = [];
    const activeMembers = new Set();
    const pending = [];
    let done = 0;
    let queued = 0;
    for (const task of tasks) {
        if (task.status === "done") done += 1;
        if (task.status === "queued") queued += 1;
        if (task.status === "reported") pending.push(task);
        if (task.status === "active") {
            activeTasks.push(task);
            if (roster.has(task.assignee)) activeMembers.add(task.assignee);
        }
        const rank = MEMBER_ACTIVITY_RANK[task.status] ?? 0;
        if (rank > (MEMBER_ACTIVITY_RANK[activities.get(task.assignee)] ?? 0)) {
            activities.set(task.assignee, task.status);
        }
    }
    return { activities, activeTasks, activeCount: activeMembers.size, pending, done, total: tasks.length, queued };
}

function pendingReviewIndex(pending, id) {
    return Math.max(0, pending.findIndex((task) => task.id === id));
}

function stepPendingReview(pending, selection, direction) {
    if (pending.length < 2) return selection;
    const index = pendingReviewIndex(pending, selection.id);
    const next = (index + direction + pending.length) % pending.length;
    return { id: pending[next].id, expanded: selection.id === pending[index].id && selection.expanded };
}

// 跳过输入控件、输入法组合和已被宿主处理的按键；长按只允许翻页。
function pendingReviewShortcut(event, { count, overlayOpen }) {
    if (count === 0 || overlayOpen || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return null;
    const target = event.target;
    if (target?.isContentEditable || target?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return null;
    const key = event.key.toLowerCase();
    if (count > 1 && key === "j") return "next";
    if (count > 1 && key === "k") return "previous";
    if (event.repeat) return null;
    if (key === "a") return "accept";
    if (key === "r") return "revise";
    return null;
}

function reviewAvailability(task, onReview, busy, revising) {
    const visible = task.status === "reported" && typeof onReview === "function";
    return { visible, canAccept: visible && !busy && !revising, canRevise: visible && !busy };
}

function chatTimestamp(value) {
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    if (typeof value !== "string" || value === "") return null;
    const timestamp = Date.parse(value);
    return Number.isNaN(timestamp) ? null : timestamp;
}

function taskElapsed(task, now) {
    const start = chatTimestamp(task.dispatchedAt) ?? chatTimestamp(task.createdAt);
    if (start === null) return null;
    const seconds = Math.max(0, Math.floor((now - start) / 1000));
    return `${Math.floor(seconds / 60)}m${String(seconds % 60).padStart(2, "0")}s`;
}

function stalledTaskMinutes(task, now) {
    const start = chatTimestamp(task.dispatchedAt);
    if (task.status !== "active" || start === null) return null;
    const minutes = Math.floor((now - start) / 60_000);
    return minutes >= TASK_STALL_MINUTES ? minutes : null;
}

function recordTaskId(record) {
    if (record.taskId !== undefined && record.taskId !== null) return String(record.taskId);
    if (record.kind !== "report") return "";
    return /^【([^】]+)】/u.exec(String(record.content ?? ""))?.[1] ?? "";
}

// 快照只保存最近一次汇报；不要把新一轮的文件和风险贴到旧消息上。
function currentReportTask(record, task) {
    if (record.kind !== "report") return null;
    if (typeof task?.summary !== "string" || task.summary.trim() === "") return null;
    const prefix = `【${task.id}】`;
    const raw = String(record.content ?? "");
    const summary = raw.startsWith(prefix) ? raw.slice(prefix.length) : raw;
    const sent = chatTimestamp(record.ts);
    const reported = chatTimestamp(task.reportedAt);
    if (sent !== null && reported !== null && sent < reported) return null;
    return summary.trim() === task.summary.trim() ? task : null;
}

// 只识别列表和验收标记；不执行 Markdown/HTML，其他正文保留原顺序。
function reportSections(summary) {
    const sections = [];
    let hasChecks = false;
    for (const raw of summary.split(/\r?\n/u)) {
        const trimmed = raw.trim();
        const bullet = /^(?:[-*+]\s+|\d+[.)、]\s*)(.+)$/u.exec(trimmed);
        const text = bullet?.[1] ?? trimmed;
        const check = /^(✅|❌|⚠\uFE0F?|\[[xX ]\])\s*/u.exec(text);
        const item = bullet !== null || check !== null;
        const verdict = check === null ? "" : /^(✅|\[[xX]\])$/u.test(check[1])
            ? "pass" : check[1] === "❌" ? "fail" : check[1] === "[ ]" ? "" : "warn";
        const type = item ? "checks" : "text";
        const line = item ? { text, verdict } : raw;
        const last = sections.at(-1);
        if (last?.type === type) last.lines.push(line);
        else sections.push({ type, lines: [line] });
        hasChecks ||= item;
    }
    return hasChecks ? sections : null;
}

function chatSearchPattern(query, flags = "iu") {
    return query === "" ? null : new RegExp(query.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"), flags);
}

function matchesChatRecord(record, taskId, assignee, report, filter, pattern, memberMap) {
    if (filter.kind !== "" && record.kind !== filter.kind) return false;
    if (filter.member !== "" && ![record.from, record.to, assignee].includes(filter.member)) return false;
    if (filter.from && filter.from !== record.from) return false;
    if (filter.to && filter.to !== record.to) return false;
    if (filter.task !== "" && taskId !== filter.task) return false;
    if (pattern === null) return true;
    return [record.content, senderLabel(record, memberMap), record.to, KIND_LABELS[record.kind], taskId,
        report?.subject, report?.upstreamImpact, report?.risks, ...(report?.changedPaths ?? [])]
        .some((text) => typeof text === "string" && pattern.test(text));
}

function buildChatGroups(records, filter, taskMap, memberMap) {
    const groups = [];
    const pattern = chatSearchPattern(filter.query.trim());
    let previous = null;
    let group = null;
    records.forEach((record, index) => {
        if (previous?.from !== record.from || previous?.to !== record.to || previous?.kind !== record.kind) group = null;
        previous = record;
        const taskId = recordTaskId(record);
        const linkedTask = taskMap.get(taskId);
        const task = currentReportTask(record, linkedTask);
        const sections = task === null ? null : reportSections(task.summary);
        if (!matchesChatRecord(record, taskId, linkedTask?.assignee, task, filter, pattern, memberMap)) return;
        const item = { key: `message:${record.id ?? index}`, record, task, taskId, sections };
        if (group === null) {
            group = { key: item.key, items: [] };
            groups.push(group);
        }
        group.items.push(item);
    });
    return groups;
}

function chatParticipants(messages, field, selected) {
    return [...new Set([selected, ...messages.map((record) => record[field])].filter(Boolean))];
}

// 仅替换光标所在 @ 词，保留前后草稿；不会把邮箱的 @ 当成提及。
function mentionAtCaret(draft, caret) {
    const before = draft.slice(0, caret);
    const match = /(?:^|\s)@([^\s@]*)$/u.exec(before);
    if (match === null) return null;
    const tail = /^[^\s@]*/u.exec(draft.slice(caret))[0];
    return { start: caret - match[1].length - 1, end: caret + tail.length, query: match[1] };
}

function applyMention(draft, mention, name) {
    const prefix = draft.slice(0, mention.start) + `@${name} `;
    const suffix = draft.slice(mention.end).replace(/^ /u, "");
    return { text: prefix + suffix, caret: prefix.length };
}

export { CHAT_FILTERS, EMPTY_CHAT_FILTER, MEMBER_ACTIVITY_LABELS, teamChatMetrics, pendingReviewIndex, stepPendingReview, pendingReviewShortcut, reviewAvailability, chatTimestamp, taskElapsed, stalledTaskMinutes, recordTaskId, reportSections, chatSearchPattern, buildChatGroups, chatParticipants, mentionAtCaret, applyMention };
