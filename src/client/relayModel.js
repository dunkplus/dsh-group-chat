// 按任务编号推导派单、汇报与接力方向，提供接力图的几何坐标。
import { chatTimestamp, recordTaskId } from "./chatModel.js";
import { STUDIO_CAPTAIN_ID, studioMemberId } from "./studioModel.js";

const RELAY_TYPES = [["assignment", "派单"], ["report", "汇报"], ["relay", "接力（推断）"]];
const relayTaskOrder = new Intl.Collator("en", { numeric: true });

function relayTaskPairs(tasks) {
    const byId = new Map();
    for (const task of tasks) {
        if (!task?.id) continue;
        byId.set(String(task.id), task);
    }
    return [...byId.entries()].sort(([first], [second]) => relayTaskOrder.compare(first, second));
}

function addRelayEdge(edges, kind, from, to, taskId, previousId) {
    const id = JSON.stringify([kind, from, to]);
    if (!edges.has(id)) edges.set(id, { id, kind, from, to, taskIds: [], handoffs: [] });
    const edge = edges.get(id);
    edge.taskIds.push(taskId);
    if (previousId !== undefined) edge.handoffs.push(`${previousId} → ${taskId}`);
}

function followsAcceptance(previous, next) {
    if (previous.status !== "done" || previous.assignee === next.assignee) return false;
    const dispatched = chatTimestamp(next.dispatchedAt);
    if (next.status === "queued" || (next.status === "cancelled" && dispatched === null)) return false;
    const nextTime = dispatched ?? chatTimestamp(next.createdAt);
    const completed = chatTimestamp(previous.closedAt);
    // 流转时间完整时排除先派后验；旧数据只按顺序作弱推断，界面明确标注。
    return completed === null || nextTime === null || completed <= nextTime;
}

function buildRelayEdges(nodes, tasks, messages) {
    const nodeIds = new Set(nodes.map(({ id }) => id));
    const hasMember = (task) => typeof task?.assignee === "string" && nodeIds.has(studioMemberId(task.assignee));
    const ordered = relayTaskPairs(tasks);
    const reports = new Set(messages.filter((message) => message?.kind === "report").map(recordTaskId));
    const edges = new Map();
    ordered.forEach(([id, task], index) => {
        if (!hasMember(task)) return;
        const member = studioMemberId(task.assignee);
        addRelayEdge(edges, "assignment", STUDIO_CAPTAIN_ID, member, id);
        if (task.status === "reported" || task.status === "done" || chatTimestamp(task.reportedAt) !== null || reports.has(id)) {
            addRelayEdge(edges, "report", member, STUDIO_CAPTAIN_ID, id);
        }
        const previous = ordered[index - 1];
        // 保留整个编号顺序，缺负责人的任务不会被跳过并伪连前后工位。
        if (previous && hasMember(previous[1]) && followsAcceptance(previous[1], task)) {
            addRelayEdge(edges, "relay", studioMemberId(previous[1].assignee), member, id, previous[0]);
        }
    });
    return [...edges.values()];
}

function relayLayout(nodes) {
    const ringCapacity = 10;
    const rings = Math.max(1, Math.ceil((nodes.length - 1) / ringCapacity));
    const outer = 122 + (rings - 1) * 102;
    const width = 2 * (outer + 63);
    const height = 2 * (outer + 49);
    const points = nodes.map((node, index) => {
        const cx = width / 2;
        const cy = height / 2;
        if (index === 0) return { ...node, x: cx, y: cy };
        const ring = Math.floor((index - 1) / ringCapacity);
        const count = Math.min(ringCapacity, nodes.length - 1 - ring * ringCapacity);
        const angle = Math.PI / 2 + ((index - 1) % ringCapacity) * 2 * Math.PI / count;
        const radius = 122 + ring * 102;
        return { ...node, x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius };
    });
    return { width, height, points };
}

function relayGeometry(from, to) {
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    if (distance === 0) return null;
    const dx = (to.x - from.x) / distance;
    const dy = (to.y - from.y) / distance;
    const gap = Math.min(22, distance / 3);
    const bend = Math.min(32, distance * 0.32);
    const start = [from.x + dx * gap, from.y + dy * gap];
    const finish = [to.x - dx * gap, to.y - dy * gap];
    const mid = [(from.x + to.x) / 2 - dy * bend, (from.y + to.y) / 2 + dx * bend];
    return { path: `M ${start.join(" ")} Q ${mid.join(" ")} ${finish.join(" ")}`, label: mid.map((value, axis) => (start[axis] + 2 * value + finish[axis]) / 4) };
}

export { RELAY_TYPES, buildRelayEdges, relayLayout, relayGeometry };
