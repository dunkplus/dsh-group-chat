// 提供消息标签、时间格式、会话短标识和成员任务状态判定。

function formatTime(ts) {
    var date = new Date(ts);
    if (Number.isNaN(date.getTime()))
        return "";
    var hh = String(date.getHours()).padStart(2, "0");
    var mm = String(date.getMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
}

var KIND_LABELS = {
    system: "系统",
    user: "我",
    leader: "发言",
    assignment: "派单",
    direct: "追问",
    peer: "互聊",
    report: "汇报",
    review: "验收",
};

function senderLabel(record, memberMap) {
    if (record.from === "user")
        return "我";
    if (record.from === "leader")
        return "👑 Leader";
    if (record.from === "system")
        return "";
    var member = memberMap.get(record.from);
    return member !== undefined ? member.name : String(record.from);
}

function memberWorkState(member, tasks) {
    var owned = (tasks ?? []).filter((task) => task.assignee === member.name);
    if (owned.some((task) => task.status === "active"))
        return "busy";
    if (owned.some((task) => task.status === "reported"))
        return "reported";
    if (owned.some((task) => task.status === "queued"))
        return "busy";
    if (owned.length > 0 && owned.every((task) => task.status === "done"))
        return "done";
    return "";
}

function shortId(id) {
    var text = String(id ?? "");
    return text.length <= 8 ? text : `${text.slice(0, 8)}…`;
}

export { formatTime, KIND_LABELS, senderLabel, memberWorkState, shortId };
