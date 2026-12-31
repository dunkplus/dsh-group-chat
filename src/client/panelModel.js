// 定义队伍跟随、会话入群、离开摘要及后端动作反馈的纯逻辑。
import { PANEL_AWAY_MINUTES } from "./constants.js";
import { chatTimestamp } from "./chatModel.js";
import { shortId } from "./utils.js";

const INITIAL_TEAM_SELECTION = { sessionId: null, key: "", manual: false };

function teamPanelKey(team) {
    return `${team.workspace}\u0000${team.id}`;
}

function teamRowIdentity(team) {
    return JSON.stringify([teamPanelKey(team), team.createdAt]);
}

// 无匹配且旧队仍在时继续显示旧队；删除旧队后才改选剩余团队。
function followPanelTeam(rows, sessionId, previous) {
    const selected = rows.find((row) => teamPanelKey(row) === previous.key);
    const manual = sessionId === previous.sessionId && previous.manual && selected !== undefined;
    const mine = sessionId === null ? [] : rows.filter((row) => row.captainSessionId === sessionId);
    const candidates = mine.some((row) => !row.dissolvedAt) ? mine.filter((row) => !row.dissolvedAt) : mine;
    const next = manual || candidates.includes(selected) ? selected : candidates[0] ?? selected ?? (previous.key !== "" ? rows[0] : undefined);
    const key = next === undefined ? "" : teamPanelKey(next);
    return key === previous.key && manual === previous.manual && sessionId === previous.sessionId
        ? previous : { sessionId, key, manual };
}

function isTeamDeletionBlocked(error) {
    return error?.status === 409 && error.code === "team-busy";
}

function canRetireMember(team, member) {
    return Boolean(team && !team.dissolvedAt && member?.status === "active");
}

function activePullMembers(team) {
    return (team.members ?? []).filter((member) => member.status !== "removed");
}

// 消费 /state 的 childSessionId 和 forkedFrom；后端仍负责校验会话别名与并发修改。
function availablePullSessions(sessions, team) {
    const occupied = new Set(activePullMembers(team).flatMap((member) => [member.childSessionId, member.forkedFrom]));
    return sessions.filter((session) => typeof session?.id === "string" && session.id.trim() !== "").map((session) => {
        const unavailable = session.id === team.captainSessionId ? "本群队长" : occupied.has(session.id) ? "已在本队" : "";
        return { ...session, disabled: unavailable !== "", unavailable };
    });
}

function pullSessionFields(team, session, mode = "join") {
    const title = session.title?.trim() || shortId(session.id);
    const taken = new Set(activePullMembers(team).map((member) => member.name));
    let name = title;
    for (let suffix = 2; taken.has(name); suffix += 1) name = `${title} (${suffix})`;
    // 路由允许省略 name，但不允许缺少 role；这是已存在的通用角色兜底。
    return { session: session.id, name, role: "通用协作者", mode };
}

function awayReportCounts(previousSeenAt, now, messages, pending) {
    if (!(previousSeenAt > 0) || now - previousSeenAt < PANEL_AWAY_MINUTES * 60_000) return null;
    const reports = messages.filter((record) => record.kind === "report" && (chatTimestamp(record.ts) ?? 0) > previousSeenAt).length;
    return reports > 0 || pending > 0 ? { reports, pending } : null;
}

function panelOutcome(action, body) {
    if (action === "dispatch") {
        if (body.delivered) return { text: `${body.task?.id ?? "任务"} 已派发。` };
        return { text: `任务已排队，尚未投递。${body.deliveryNote ? ` ${body.deliveryNote}` : ""}`, warning: true };
    }
    if (action === "revision") {
        return body.task?.status === "reported"
            ? { text: body.report || "返工指令未送达，任务仍待验收。", warning: true }
            : { text: "已打回，返工任务已安排。" };
    }
    if (action === "accepted") return { text: body.report || "验收已通过。", warning: body.report?.includes("自动派发失败") ?? false };
    if (action === "ask") {
        if (body.mode === "queue") return { text: "已排队，成员空闲后接收。" };
        if (body.mode === "steer") return { text: "消息已送达成员。" };
        return { text: `成员未接收，消息已记录。${body.mode?.startsWith("offline:") ? ` ${body.mode.slice(8)}` : ""}`, warning: true };
    }
    if (action === "model") {
        const updated = body.updated?.length ?? 0;
        const skipped = body.skipped?.length ?? 0;
        return { text: `已更新 ${updated} 人${skipped ? `，跳过 ${skipped} 名忙碌成员` : ""}。`, warning: skipped > 0 };
    }
    if (action === "cancel") return { text: body.report || "任务已撤单。" };
    if (action === "delete") return { text: body.report || "群聊已删除。" };
    if (action === "fire") return { text: body.report || "成员已退休。" };
    if (action === "pull") {
        const name = body.member?.name ? `「${body.member.name}」` : "所选会话";
        return { text: body.member?.source === "fork" ? `${name}的副本已加入群聊，原会话继续独立运行。` : `${name}的会话本体已加入群聊。` };
    }
    const labels = { create: "群聊已创建。", hire: "成员已加入团队。", saved: "模型设置已保存。" };
    return { text: labels[action] };
}

export { INITIAL_TEAM_SELECTION, teamPanelKey, teamRowIdentity, followPanelTeam, isTeamDeletionBlocked, canRetireMember, availablePullSessions, pullSessionFields, awayReportCounts, panelOutcome };
