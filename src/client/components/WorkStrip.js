// 在消息流末端显示真实活跃任务和逐秒更新的作业时间。
import { React, h } from "../runtime.js";
import { roleProfile } from "../appearance.js";
import { taskElapsed, stalledTaskMinutes } from "../chatModel.js";
import { RoleAvatar } from "./RoleAvatar.js";

function WorkStrip({ tasks, memberMap, onCancel, onRemind }) {
    const [now, setNow] = React.useState(Date.now);
    React.useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, []);
    const active = tasks.filter((task) => task.status === "active");
    const queued = tasks.filter((task) => task.status === "queued");
    const cancelButton = (task) => onCancel ? h("button", { type: "button", onClick: () => onCancel(task) }, "撤单") : null;
    return h("div", { className: "dtc-work-zone" },
        active.length > 0 ? h("ul", { className: "dtc-work-strip", "aria-label": "作业中" }, active.map((task) => {
        const member = memberMap.get(task.assignee);
        const profile = roleProfile(member?.role);
        const roleLabel = member?.roleTitle ?? profile.label;
        const elapsed = taskElapsed(task, now);
        const stalled = stalledTaskMinutes(task, now);
        return h("li", { className: "dtc-work-item", key: task.id, title: `${task.id} · ${task.subject}` },
            h(RoleAvatar, { role: member?.role, activity: "active", size: "tiny" }),
            h("span", null, `${roleLabel}-${task.assignee} 正在${profile.phrase}…`),
            elapsed === null || stalled !== null ? null : h("span", { className: "dtc-work-time" }, `（已耗时 ${elapsed}）`),
            stalled === null ? null : h("span", { className: "dtc-stall-hint" }, `已作业 ${stalled} 分钟，可能卡住`),
            stalled !== null && onRemind && member && member.status !== "removed" ? h("button", { type: "button", onClick: () => onRemind(task) }, "催办") : null,
            cancelButton(task));
    })) : null,
        queued.length > 0 ? h("details", { className: "dtc-queue-strip" }, h("summary", null, `${queued.length} 项排队中`),
            h("ul", { className: "dtc-work-strip", "aria-label": "排队任务" }, queued.map((task) => h("li", { key: task.id, className: "dtc-work-item" },
                h("span", null, `${task.id} · ${task.assignee} · ${task.subject}`), cancelButton(task))))) : null);
}

export { WorkStrip };
