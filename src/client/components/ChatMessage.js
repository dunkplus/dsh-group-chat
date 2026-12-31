// 渲染聚簇消息头、可高亮气泡、结构化汇报和历史原文。
import { React, h } from "../runtime.js";
import { KIND_LABELS, senderLabel, formatTime } from "../utils.js";
import { chatSearchPattern } from "../chatModel.js";
import { RoleAvatar, SessionBadge } from "./RoleAvatar.js";
import { ReviewActions } from "./ReviewActions.js";

function highlightChatText(value, query) {
    const text = String(value ?? "");
    const pattern = chatSearchPattern(query, "giu");
    if (pattern === null) return text;
    const parts = [];
    let cursor = 0;
    for (const match of text.matchAll(pattern)) {
        if (cursor < match.index) parts.push(text.slice(cursor, match.index));
        parts.push(h("mark", { key: match.index }, match[0]));
        cursor = match.index + match[0].length;
    }
    return parts.length === 0 ? text : [...parts, text.slice(cursor)];
}

function PlainChatBubble({ text, query }) {
    const [expanded, setExpanded] = React.useState(false);
    const collapse = text.length > 320 && !expanded && query === "";
    return h("div", { className: "dtc-bubble" },
        highlightChatText(collapse ? `${text.slice(0, 320)}…` : text, query),
        collapse ? h("button", { type: "button", className: "dtc-expand", onClick: () => setExpanded(true) }, " 展开全部") : null);
}

function ReportChecklist({ sections, query }) {
    let firstList = true;
    return sections.map((section, index) => {
        if (section.type === "text") {
            const text = section.lines.join("\n");
            return text.trim() === "" ? null : h("div", { key: index, className: "dtc-report-text" }, highlightChatText(text, query));
        }
        const showLabel = firstList;
        firstList = false;
        return h("div", { key: index, className: "dtc-report-checks" },
            showLabel ? h("strong", { className: "dtc-report-label" }, "逐条验收对照") : null,
            h("ul", null, section.lines.map((item, line) => h("li", { key: line, "data-verdict": item.verdict || undefined }, highlightChatText(item.text, query)))));
    });
}

function ReportCard({ task, sections, query = "", onPreview, onReview, isReviewBusy, compact = false, reviewShortcutRef }) {
    return h("div", { className: "dtc-report-card" },
        h("div", { className: "dtc-report-heading" },
            h("span", { className: "dtc-fork-tag" }, highlightChatText(task.id, query)),
            h("strong", null, highlightChatText(task.subject, query))),
        compact ? h("p", { className: "dtc-card-excerpt" }, task.summary || "暂无汇报正文。") :
            sections !== null ? h(ReportChecklist, { sections, query }) : h(PlainChatBubble, { text: task.summary || "暂无汇报正文。", query }),
        !compact && task.changedPaths?.length > 0 ? h("div", null,
            h("strong", { className: "dtc-report-label" }, "改动文件"),
            h("ul", { className: "dtc-file-list" }, task.changedPaths.map((path, index) =>
                h("li", { key: index }, h("button", { type: "button", className: "dtc-file-chip", title: path, onClick: () => onPreview(path) }, highlightChatText(path, query)))))) : null,
        !compact && task.upstreamImpact ? h("div", { className: "dtc-report-impact" },
            h("strong", { className: "dtc-report-label" }, "上下游影响"), highlightChatText(task.upstreamImpact, query)) : null,
        !compact && task.risks ? h("div", { className: "dtc-report-risk" },
            h("strong", { className: "dtc-report-label" }, "风险提示"), highlightChatText(task.risks, query)) : null,
        h(ReviewActions, { task, onReview, isReviewBusy, reviewShortcutRef }));
}

function ChatMessage({ item, grouped, memberMap, activities, query, jumpRef, reportActions }) {
    const { record, task, sections } = item;
    const from = record.from ?? "system";
    const peer = record.kind === "peer";
    const tone = peer ? "member" : ["user", "leader", "system"].includes(from) ? from : "member";
    const label = peer ? `${from} → ${record.to}` : senderLabel(record, memberMap);
    const kind = KIND_LABELS[record.kind] ?? record.kind;
    const member = memberMap.get(from);
    return h("article", {
        ref: jumpRef,
        className: `dtc-msg ${tone}${peer ? " dtc-peer" : ""}${grouped ? " dtc-continued" : ""}${jumpRef ? " dtc-jumped" : ""}`,
        "data-dtc-report-id": task?.id,
        tabIndex: task ? -1 : undefined,
    }, !grouped && tone !== "system" ? h(RoleAvatar, { role: member?.role, activity: activities.get(from) }) : null,
    h("div", { className: "dtc-message-body" },
        h("div", { className: "dtc-meta" },
            (!grouped || peer) && label !== "" ? h("strong", null, highlightChatText(label, query)) : null,
            !grouped && kind !== undefined && record.kind !== "user" ? h("span", { className: "dtc-kind" }, highlightChatText(kind, query)) : null,
            !grouped ? h(SessionBadge, { source: member?.source }) : null,
            record.ts !== undefined ? h("time", null, formatTime(record.ts)) : null),
        task !== null ? h(ReportCard, { task, sections, query, ...reportActions }) :
            h(PlainChatBubble, { text: String(record.content ?? ""), query })));
}

export { ChatMessage, ReportCard, PlainChatBubble };
