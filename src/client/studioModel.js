// 推导办公室工位、今日事件与逐事件回放，不读取网络或操作页面。
import { chatTimestamp, recordTaskId } from "./chatModel.js";
import { KIND_LABELS } from "./utils.js";

const STUDIO_CAPTAIN_ID = "captain";
const STUDIO_STATES = {
    active: "作业中", reported: "待验收", queued: "排队中", idle: "空闲", offline: "离线", removed: "已移除",
};
const LIVE_STUDIO_REPLAY = { key: null, playing: false };

function studioMemberId(name) {
    return `member:${name}`;
}

function studioNodes(members, activities, captainOnline) {
    const nodes = new Map([[STUDIO_CAPTAIN_ID, {
        id: STUDIO_CAPTAIN_ID, name: "队长", state: captainOnline === false ? "offline" : "idle",
    }]]);
    for (const member of members) {
        if (typeof member?.name !== "string" || member.name === "") continue;
        const id = studioMemberId(member.name);
        // 成员快照不含实时在线位；未创建子会话并不等于离线。
        const state = member.status === "removed" || member.status === "offline"
            ? member.status : activities.get(member.name) ?? "idle";
        nodes.set(id, { id, name: member.name, role: member.role, roleTitle: member.roleTitle, state });
    }
    return [...nodes.values()];
}

function studioFloor(nodes) {
    const width = 396;
    const columns = 3;
    const memberCount = Math.max(0, nodes.length - 1);
    const height = Math.max(124, 106 + Math.ceil(memberCount / columns) * 105);
    const desks = nodes.map((node, index) => {
        if (index === 0) return { ...node, x: width / 2, y: 50 };
        const row = Math.floor((index - 1) / columns);
        const column = (index - 1) % columns;
        const seats = Math.min(columns, memberCount - row * columns);
        return { ...node, x: width * (column + 0.5 + (columns - seats) / 2) / columns, y: 150 + row * 105 };
    });
    return { width, height, desks };
}

function localStudioDay(now) {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    return [start.getTime(), end.getTime()];
}

function studioActorId(name, kind) {
    if (typeof name !== "string" || !name) return null;
    if (kind === "peer") return studioMemberId(name);
    if (name === "leader") return STUDIO_CAPTAIN_ID;
    if (["system", "user", "room"].includes(name)) return null;
    return studioMemberId(name);
}

function studioActorLabel(name, kind) {
    if (kind === "peer") return name || "未知成员";
    if (name === "leader") return "队长";
    if (name === "user") return "我";
    if (name === "system") return "系统";
    if (name === "room") return "群聊";
    return name || "未知";
}

function studioExcerpt(value) {
    const text = String(value ?? "").trim().replace(/\s+/gu, " ");
    return text.length > 160 ? `${text.slice(0, 160)}…` : text;
}

function studioChatEvent(record, index, task) {
    const kind = record.kind;
    const from = studioActorLabel(record.from, kind);
    const to = record.to && record.to !== "room" ? studioActorLabel(record.to, kind) : "";
    const label = kind === "user" || kind === "leader" ? "发言" : KIND_LABELS[kind] ?? "消息";
    const actors = [studioActorId(record.from, kind), studioActorId(record.to, kind)];
    if (task?.assignee) actors.push(studioMemberId(task.assignee));
    return {
        key: `chat:${record.id ?? index}`, ts: chatTimestamp(record.ts), kind, label,
        actor: to ? `${from} → ${to}` : from, actors: [...new Set(actors.filter(Boolean))],
        text: studioExcerpt(record.content) || "（无正文）",
    };
}

function studioTaskEvent(task, phase, ts) {
    return {
        key: `task:${task.id}:${phase}:${ts}`, ts, kind: phase,
        label: phase === "dispatch" ? "开始作业" : "提交汇报",
        actor: task.assignee || "未指定负责人",
        actors: task.assignee ? [STUDIO_CAPTAIN_ID, studioMemberId(task.assignee)] : [STUDIO_CAPTAIN_ID],
        text: `${task.id} · ${studioExcerpt(task.subject) || "未命名任务"}`,
    };
}

function buildStudioEvents(tasks, messages, now) {
    const [start, end] = localStudioDay(now);
    const inDay = (ts) => ts !== null && ts >= start && ts < end;
    const byId = new Map(tasks.filter((task) => task?.id).map((task) => [String(task.id), task]));
    const events = new Map();
    const lastChatReport = new Map();
    messages.forEach((record, index) => {
        if (!record || !inDay(chatTimestamp(record.ts))) return;
        const id = recordTaskId(record);
        const event = studioChatEvent(record, index, byId.get(id));
        events.set(event.key, event);
        if (record.kind === "report" && id) lastChatReport.set(id, Math.max(lastChatReport.get(id) ?? 0, event.ts));
    });
    for (const [id, task] of byId) {
        const dispatched = chatTimestamp(task.dispatchedAt);
        const reported = chatTimestamp(task.reportedAt);
        if (inDay(dispatched)) {
            const event = studioTaskEvent(task, "dispatch", dispatched);
            events.set(event.key, event);
        }
        // 任务快照补齐窗口之外的汇报；同一轮若已在群聊中则不重放两次。
        if (inDay(reported) && (lastChatReport.get(id) ?? -Infinity) < reported) {
            const event = studioTaskEvent(task, "report", reported);
            events.set(event.key, event);
        }
    }
    return [...events.values()].sort((left, right) => left.ts - right.ts);
}

function toggleStudioReplay(replay, events) {
    if (replay.playing) return { ...replay, playing: false };
    if (events.length === 0) return LIVE_STUDIO_REPLAY;
    const index = events.findIndex((event) => event.key === replay.key);
    const nextIndex = index < 0 || index === events.length - 1 ? 0 : index;
    return { key: events[nextIndex].key, playing: nextIndex < events.length - 1 };
}

function stepStudioReplay(replay, events) {
    if (!replay.playing) return replay;
    const index = events.findIndex((event) => event.key === replay.key);
    if (index < 0) return LIVE_STUDIO_REPLAY;
    const next = events[index + 1];
    return next ? { key: next.key, playing: index + 2 < events.length } : { ...replay, playing: false };
}

export { STUDIO_CAPTAIN_ID, STUDIO_STATES, LIVE_STUDIO_REPLAY, studioMemberId, studioNodes, studioFloor, buildStudioEvents, toggleStudioReplay, stepStudioReplay };
