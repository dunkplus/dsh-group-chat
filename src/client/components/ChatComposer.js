// 保留原来的发送行为，在草稿光标处提供可用键盘操作的成员提及。
import { React, h } from "../runtime.js";
import { MEMBER_ACTIVITY_LABELS, mentionAtCaret, applyMention } from "../chatModel.js";
import { RoleAvatar, SessionBadge } from "./RoleAvatar.js";

function MentionOptions({ listId, choices, active, activities, onChoose }) {
    return h("div", { id: listId, role: "listbox", className: "dtc-mentions", "aria-label": "提及成员" },
        choices.map((member, index) => {
            const activity = activities.get(member.name) ?? "idle";
            return h("div", {
                key: member.name,
                id: `${listId}-${index}`,
                role: "option",
                className: "dtc-member-option",
                "aria-selected": index === active,
                onMouseDown: (event) => event.preventDefault(),
                onClick: () => onChoose(member),
            }, h(RoleAvatar, { role: member.role, activity, size: "small" }),
            h("span", { className: "dtc-member-option-name" }, member.name),
            h(SessionBadge, { source: member.source }),
            h("span", { className: "dtc-option-state" }, MEMBER_ACTIVITY_LABELS[activity]));
        }));
}

function ChatComposer({ draft, setDraft, sending, onSend, members, activities, teamKey }) {
    const textarea = React.useRef(null);
    const nextCaret = React.useRef(null);
    const listId = `dtc-mentions-${React.useId()}`;
    const [selection, setSelection] = React.useState(null);
    const [dismissed, setDismissed] = React.useState(null);
    const [highlighted, setHighlighted] = React.useState(0);
    const valid = selection?.teamKey === teamKey && selection.draft === draft;
    const mention = valid && selection.start === selection.end ? mentionAtCaret(draft, selection.start) : null;
    const dismissedHere = dismissed?.draft === draft && dismissed.start === selection?.start && dismissed.teamKey === teamKey;
    const choices = mention === null || dismissedHere ? [] : members.filter((member) =>
        member.name.toLocaleLowerCase().includes(mention.query.toLocaleLowerCase()));
    const active = Math.min(highlighted, choices.length - 1);

    React.useLayoutEffect(() => {
        if (nextCaret.current === null || textarea.current === null) return;
        const position = nextCaret.current;
        nextCaret.current = null;
        textarea.current.focus();
        textarea.current.setSelectionRange(position, position);
    });
    React.useEffect(() => {
        if (active < 0) return;
        document.getElementById(`${listId}-${active}`)?.scrollIntoView?.({ block: "nearest" });
    }, [active, choices[active]?.name, listId]);

    const updateSelection = (target) => {
        const start = target.selectionStart;
        const end = target.selectionEnd;
        if (selection?.draft !== target.value || selection?.start !== start || selection?.end !== end || selection?.teamKey !== teamKey) {
            setSelection({ draft: target.value, start, end, teamKey });
            setDismissed(null);
            setHighlighted(0);
        }
    };
    const choose = (member) => {
        if (mention === null) return;
        const result = applyMention(draft, mention, member.name);
        nextCaret.current = result.caret;
        setSelection(null);
        setHighlighted(0);
        setDraft(result.text);
    };
    const sendDraft = () => {
        setSelection(null);
        void onSend();
    };
    const onKeyDown = (event) => {
        if (event.nativeEvent?.isComposing || event.keyCode === 229) return;
        if (choices.length > 0 && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            const direction = event.key === "ArrowDown" ? 1 : -1;
            setHighlighted((active + direction + choices.length) % choices.length);
        } else if (choices.length > 0 && event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            setDismissed(selection);
        } else if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            if (active >= 0) choose(choices[active]);
            else sendDraft();
        }
    };

    return h("div", { className: "dtc-composer" },
        h("div", { className: "dtc-composer-input" },
            choices.length > 0 ? h(MentionOptions, { listId, choices, active, activities, onChoose: choose }) : null,
            h("textarea", {
                ref: textarea,
                value: draft,
                placeholder: "给团队发消息（@成员名 直聊该成员，普通消息由 Leader 处理）：Enter 发送，Shift+Enter 换行",
                "aria-label": "给团队发消息",
                "aria-autocomplete": "list",
                "aria-controls": active >= 0 ? listId : undefined,
                "aria-activedescendant": active >= 0 ? `${listId}-${active}` : undefined,
                onChange: (event) => { setDraft(event.target.value); updateSelection(event.target); },
                onSelect: (event) => updateSelection(event.target),
                onFocus: (event) => updateSelection(event.target),
                onBlur: () => setSelection(null),
                onKeyDown,
            })),
        h("button", { type: "button", onClick: sendDraft, disabled: sending || draft.trim() === "" }, sending ? "发送中…" : "发送"));
}

export { ChatComposer };
