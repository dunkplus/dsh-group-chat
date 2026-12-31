// 提供消息类型、成员、任务与关键词组合筛选。
import { React, h } from "../runtime.js";
import { CHAT_FILTERS, EMPTY_CHAT_FILTER, MEMBER_ACTIVITY_LABELS, chatParticipants } from "../chatModel.js";
import { RoleAvatar, SessionBadge } from "./RoleAvatar.js";

function FilterMemberPicker({ members, activities, value, onChange }) {
    const popupRef = React.useRef(null);
    const triggerRef = React.useRef(null);
    const selected = members.find((member) => member.name === value);
    const choose = (name) => {
        onChange(name);
        if (popupRef.current !== null) popupRef.current.open = false;
        triggerRef.current?.focus();
    };
    const onKeyDown = (event) => {
        if (event.key === "Escape" && popupRef.current?.open) {
            event.preventDefault();
            popupRef.current.open = false;
            triggerRef.current?.focus();
        }
    };
    const onBlur = (event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
    };
    return h("details", { ref: popupRef, className: "dtc-member-filter", onKeyDown, onBlur },
        h("summary", { ref: triggerRef, className: "dtc-picker-trigger", title: `按成员筛选：${value || "全部成员"}` },
            selected ? h(RoleAvatar, { role: selected.role, activity: activities.get(value), size: "tiny" }) : null,
            h("span", null, value || "全部成员")),
        h("div", { className: "dtc-member-options", "aria-label": "按成员筛选" },
            h("button", { type: "button", className: "dtc-member-option", onClick: () => choose(""), "aria-pressed": value === "" }, "全部成员"),
            members.map((member) => {
                const activity = activities.get(member.name) ?? "idle";
                return h("button", { key: member.name, type: "button", className: "dtc-member-option", onClick: () => choose(member.name), "aria-pressed": value === member.name },
                    h(RoleAvatar, { role: member.role, activity, size: "small" }),
                    h("span", { className: "dtc-member-option-name" }, member.name),
                    h(SessionBadge, { source: member.source }),
                    h("span", { className: "dtc-option-state" }, MEMBER_ACTIVITY_LABELS[activity]));
            })));
}

function DirectionPicker({ choices, value, label, onChange }) {
    return h("select", { className: "dtc-task-filter", value, "aria-label": `按${label}筛选`, onChange: (event) => onChange(event.target.value) },
        h("option", { value: "" }, `全部${label}`), choices.map((name) => h("option", { key: name, value: name }, name)));
}

function ChatFilters({ filter, setFilter, members, activities, taskIds, messages }) {
    const change = (key, value) => setFilter({ ...filter, [key]: value });
    const isFiltered = Object.values(filter).some((value) => value !== "");
    return h("section", { className: "dtc-filters", "aria-label": "群聊筛选" },
        h("div", { className: "dtc-filter-types", role: "group", "aria-label": "消息类型" },
            CHAT_FILTERS.map(([kind, label]) => h("button", {
                key: kind, type: "button", className: "dtc-filter-chip", "aria-pressed": filter.kind === kind, onClick: () => change("kind", kind),
            }, label))),
        h("div", { className: "dtc-filter-fields" },
            h(FilterMemberPicker, { members, activities, value: filter.member, onChange: (value) => change("member", value) }),
            h(DirectionPicker, { label: "发件人", value: filter.from, choices: chatParticipants(messages, "from", filter.from), onChange: (value) => change("from", value) }),
            h(DirectionPicker, { label: "收件人", value: filter.to, choices: chatParticipants(messages, "to", filter.to), onChange: (value) => change("to", value) }),
            h("select", { className: "dtc-task-filter", value: filter.task, "aria-label": "按任务 ID 筛选", onChange: (event) => change("task", event.target.value) },
                h("option", { value: "" }, "全部任务"), taskIds.map((id) => h("option", { key: id, value: id }, id))),
            h("input", { type: "search", value: filter.query, placeholder: "搜索消息", "aria-label": "搜索群聊关键词", onChange: (event) => change("query", event.target.value) }),
            isFiltered ? h("button", { type: "button", className: "dtc-filter-reset", onClick: () => setFilter(EMPTY_CHAT_FILTER) }, "显示全部") : null));
}

export { ChatFilters };
