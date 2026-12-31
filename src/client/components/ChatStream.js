// 组织筛选后的消息组、待审定位与群聊尾部滚动。
import { React, h } from "../runtime.js";
import { EMPTY_CHAT_FILTER, buildChatGroups, reportSections } from "../chatModel.js";
import { ChatMessage, ReportCard } from "./ChatMessage.js";
import { WorkStrip } from "./WorkStrip.js";

function ArchivedReport({ task, targetRef, reportActions }) {
    const summary = typeof task.summary === "string" ? task.summary : "";
    const sections = reportSections(summary);
    return h("article", { ref: targetRef, className: "dtc-archived-report dtc-jumped", tabIndex: -1 },
        h("div", { className: "dtc-meta" }, `待审汇报 ${task.id} · 当前聊天窗口之外`),
        h(ReportCard, { task, sections, ...reportActions }));
}

function ChatStream({ chat, filter, taskMap, memberMap, activities, workTasks, jump, reportActions, onCancel, onRemind }) {
    const streamRef = React.useRef(null);
    const targetRef = React.useRef(null);
    const groups = React.useMemo(() => buildChatGroups(chat.messages, filter, taskMap, memberMap), [chat.messages, filter, taskMap, memberMap]);
    const lastKey = groups.at(-1)?.items.at(-1)?.key;
    const jumpTask = jump === null ? undefined : taskMap.get(jump.taskId);
    const targetKey = jumpTask === undefined ? undefined :
        groups.flatMap((group) => group.items).findLast((item) => item.task?.id === jumpTask.id)?.key;
    const atTail = filter === EMPTY_CHAT_FILTER || Object.values(filter).every((value) => value === "");
    const hasWorkTasks = workTasks.length > 0;

    React.useLayoutEffect(() => {
        if (jump === null) return;
        const target = targetRef.current;
        target?.scrollIntoView?.({ block: "nearest" });
        target?.focus({ preventScroll: true });
    }, [jump, targetKey]);

    React.useLayoutEffect(() => {
        if (jump !== null || !atTail) return;
        const stream = streamRef.current;
        if (stream !== null) stream.scrollTop = stream.scrollHeight;
    }, [lastKey, jump, atTail, hasWorkTasks]);

    const query = filter.query.trim();
    return h("section", { className: "dtc-stream", ref: streamRef, "aria-label": "群聊消息" },
        jumpTask !== undefined && targetKey === undefined ? h(ArchivedReport, { task: jumpTask, targetRef, reportActions }) : null,
        chat.loaded && groups.length === 0 && jumpTask === undefined ? h("div", { className: "dtc-empty dtc-stream-empty" },
            atTail ? "还没有群聊消息。" : "没有符合条件的消息。") : null,
        groups.map((group) => h("div", { className: "dtc-message-group", key: group.key }, group.items.map((item, index) => h(ChatMessage, {
            key: item.key,
            item,
            grouped: index > 0,
            memberMap,
            activities,
            query,
            jumpRef: item.key === targetKey ? targetRef : null,
            reportActions,
        })))),
        chat.error !== null ? h("div", { className: "dtc-banner" }, chat.error) : null,
        hasWorkTasks ? h(WorkStrip, { tasks: workTasks, memberMap, onCancel, onRemind }) : null);
}

export { ChatStream };
