// 将任务快照分入四条泳道，并按任务阶段计算可读耗时。
import { chatTimestamp, taskElapsed } from "./chatModel.js";

const BOARD_LANES = [["queued", "待派 / 排队"], ["active", "作业中"], ["reported", "待验收"], ["done", "完成"]];
const BOARD_STATUS_LABELS = { queued: "排队中", active: "作业中", reported: "待验收", done: "已完成", cancelled: "已撤单" };

function groupBoardTasks(tasks) {
    const lanes = new Map(BOARD_LANES.map(([id]) => [id, []]));
    let unclassified = 0;
    for (const task of tasks) {
        if (!task) continue;
        const lane = lanes.get(task.status === "cancelled" ? "done" : task.status);
        if (lane) lane.push(task);
        else unclassified += 1;
    }
    return { lanes, unclassified };
}

function boardDuration(task, now, dissolvedAt) {
    const archiveTime = chatTimestamp(dissolvedAt);
    const current = archiveTime === null ? now : Math.min(now, archiveTime);
    const reportTime = chatTimestamp(task.reportedAt);
    const closedTime = chatTimestamp(task.closedAt);
    const start = task.status === "queued" ? chatTimestamp(task.createdAt) : chatTimestamp(task.dispatchedAt) ?? chatTimestamp(task.createdAt);
    const stop = task.status === "done" ? reportTime ?? closedTime : task.status === "reported" ? reportTime :
        task.status === "cancelled" ? closedTime : current;
    if (start === null || stop === null) return null;
    return taskElapsed({ dispatchedAt: start }, Math.min(current, stop));
}

export { BOARD_LANES, BOARD_STATUS_LABELS, groupBoardTasks, boardDuration };
