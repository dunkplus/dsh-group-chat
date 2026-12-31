// 从团队快照汇总战报指标、成员战绩和任务验收顺序；不读取 DOM 或网络。
import { chatTimestamp } from "./chatModel.js";
import { BOARD_STATUS_LABELS } from "./boardModel.js";

const RECAP_STATUS_ORDER = ["queued", "active", "reported", "done", "cancelled"];
const RECAP_STATUS_LABELS = BOARD_STATUS_LABELS;

function recapTaskTime(task) {
    return Math.max(...[task.createdAt, task.dispatchedAt, task.reportedAt, task.closedAt].map((value) => chatTimestamp(value) ?? -Infinity));
}

function recapRevisionCount(value) {
    const count = typeof value === "number" || typeof value === "string" ? Number(value) : 0;
    return Number.isSafeInteger(count) && count > 0 ? count : 0;
}

function compareRecapTasks(left, right) {
    if (left.done !== right.done) return left.done ? -1 : 1;
    if (left.time === right.time) return left.index - right.index;
    return left.done ? left.time - right.time : right.time - left.time;
}

function buildTeamRecap(team) {
    const roster = Array.isArray(team?.members) ? team.members : [];
    const records = Array.isArray(team?.tasks) ? team.tasks : [];
    const counts = { queued: 0, active: 0, reported: 0, done: 0, cancelled: 0 };
    const members = new Map();
    for (const member of roster) {
        if (typeof member?.name !== "string" || member.name === "") continue;
        members.set(member.name, { member, done: 0, revisions: 0, latest: null, latestTime: -Infinity });
    }
    const tasks = [];
    let revisions = 0;
    let unclassified = 0;
    for (const task of records) {
        if (!task || typeof task !== "object" || Array.isArray(task)) continue;
        const done = task.status === "done";
        const activityTime = recapTaskTime(task);
        const time = done ? chatTimestamp(task.closedAt) ?? chatTimestamp(task.reportedAt) ?? Infinity : activityTime;
        const taskRevisions = recapRevisionCount(task.revisionCount);
        const fileCount = Array.isArray(task.changedPaths) ? new Set(task.changedPaths.filter((path) => typeof path === "string" && path.trim() !== "")).size : 0;
        if (Object.hasOwn(counts, task.status)) counts[task.status] += 1;
        else unclassified += 1;
        revisions += taskRevisions;
        tasks.push({ task, done, time, fileCount, index: tasks.length });
        const stats = members.get(task.assignee);
        if (!stats) continue;
        stats.done += Number(done);
        stats.revisions += taskRevisions;
        if (activityTime >= stats.latestTime) {
            stats.latest = task;
            stats.latestTime = activityTime;
        }
    }
    return {
        counts, revisions, unclassified, tasks: tasks.sort(compareRecapTasks), members: [...members.values()],
        activeMembers: [...members.values()].filter(({ member }) => member.status !== "removed").length,
        completion: tasks.length === 0 ? 0 : Math.round(100 * counts.done / tasks.length),
    };
}

function readTeamReport(payload) {
    const filename = payload?.filename;
    const markdown = payload?.markdown;
    // 服务端约定只返回安全的 .md 文件名；不把异常响应或路径写入下载属性。
    if (typeof filename !== "string" || !/^[\p{L}\p{N}_-]+\.md$/u.test(filename) || typeof markdown !== "string" || !markdown.trim()) {
        throw new Error("服务返回的 Markdown 战报无效。");
    }
    return { filename, markdown };
}

export { RECAP_STATUS_ORDER, RECAP_STATUS_LABELS, buildTeamRecap, readTeamReport };
