// 根据实际群聊契约识别验收通过与新建团队，不读取 DOM、网络或本地存储。
import { chatTimestamp } from "./chatModel.js";

function isAcceptedReview(message) {
    if (message?.kind !== "review") return false;
    if (Object.hasOwn(message, "verdict")) return message.verdict === "accepted";
    const { taskId, content, from } = message;
    // 旧版消息不含 verdict：只接受服务端「通过」分支的精确前缀。
    return from === "leader" && typeof taskId === "string" && taskId.trim() !== ""
        && typeof content === "string" && content.startsWith(`验收通过 ${taskId}「`);
}

function createReviewWatcher() {
    const seen = new Set();
    let initialized = false;
    return (messages) => {
        let accepted = false;
        for (const message of messages) {
            if (message?.kind !== "review" || typeof message.id !== "string" || !message.id.trim() || seen.has(message.id)) continue;
            seen.add(message.id);
            if (initialized && isAcceptedReview(message)) accepted = true;
        }
        // 第一批完整历史只登记，后续同批多个通过合并为一次反馈。
        initialized = true;
        return accepted;
    };
}

function teamCreationIdentity(team) {
    const timestamp = chatTimestamp(team?.createdAt);
    if (timestamp === null || typeof team?.id !== "string" || !team.id || typeof team.captainSessionId !== "string" || !team.captainSessionId) return null;
    // /team/create 响应与 /state 都有这三个字段，前者没有 workspace。
    return { key: JSON.stringify([team.captainSessionId, team.id, timestamp]), timestamp };
}

function createTeamCreationWatcher() {
    const seen = new Set();
    const consumed = new Set();
    let previousFetch = null;
    const consume = (key) => {
        if (consumed.has(key)) return false;
        consumed.add(key);
        return true;
    };
    return {
        confirm(team) {
            const identity = teamCreationIdentity(team);
            return identity !== null && consume(identity.key);
        },
        observe(rows, fetchedAt, sessionId) {
            if (!Number.isFinite(fetchedAt) || fetchedAt <= 0 || fetchedAt < (previousFetch ?? 0)) return false;
            const before = previousFetch;
            previousFetch = fetchedAt;
            let created = false;
            for (const team of rows) {
                const identity = teamCreationIdentity(team);
                if (identity === null || seen.has(identity.key)) continue;
                seen.add(identity.key);
                // 首批历史静默。用上次成功请求的开始时间排除晚发现的旧群；切换群不算建群。
                if (before !== null && team.captainSessionId === sessionId && identity.timestamp >= before && consume(identity.key)) created = true;
            }
            return created;
        },
    };
}

export { isAcceptedReview, createReviewWatcher, createTeamCreationWatcher };
