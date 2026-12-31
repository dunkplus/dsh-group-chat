// 在汇报卡内确认通过或填写返工意见；结果由当前团队统一反馈。
import { React, h } from "../runtime.js";
import { reviewAvailability } from "../chatModel.js";

function ReviewActions({ task, isReviewBusy, onReview, reviewShortcutRef }) {
    const [draft, setDraft] = React.useState(null);
    const noteRef = React.useRef(null);
    const busy = isReviewBusy?.(task.id) ?? false;
    const revising = draft !== null;
    const { visible, canAccept, canRevise } = reviewAvailability(task, onReview, busy, revising);
    React.useEffect(() => { if (revising) noteRef.current?.focus(); }, [revising]);
    const accept = () => {
        if (!canAccept || isReviewBusy?.(task.id)) return false;
        void onReview(task, "accepted", "");
        return true;
    };
    const showRevision = () => {
        if (!canRevise || isReviewBusy?.(task.id)) return false;
        if (revising) noteRef.current?.focus();
        else setDraft(task.reviewNote ?? "");
        return true;
    };
    // 快捷键只调用当前叠卡的按钮逻辑；打开过的草稿保留，不重复初始化。
    React.useImperativeHandle(reviewShortcutRef, () => ({ accept, revise: showRevision }));
    if (!visible) return null;
    return h("div", { className: "dtc-review-actions" },
        h("div", { className: "dtc-detail-row" },
            h("button", { type: "button", disabled: !canAccept, onClick: accept, "aria-keyshortcuts": reviewShortcutRef ? "A" : undefined, title: reviewShortcutRef ? "通过（A）" : undefined }, "通过"),
            !revising ? h("button", { type: "button", disabled: !canRevise, onClick: showRevision, "aria-keyshortcuts": reviewShortcutRef ? "R" : undefined, title: reviewShortcutRef ? "打回（R）" : undefined }, "打回") : null),
        draft !== null ? h("form", { className: "dtc-revision-form", onSubmit: async (event) => {
            event.preventDefault();
            if (busy || !draft.trim()) return;
            if (await onReview(task, "revision", draft.trim())) setDraft(null);
        } },
        h("label", null, "返工意见（必填）", h("textarea", {
            ref: noteRef,
            value: draft, required: true, rows: 2, disabled: busy, onChange: (event) => setDraft(event.target.value),
        })), h("div", { className: "dtc-detail-row" },
            h("button", { type: "submit", disabled: busy || !draft.trim() }, busy ? "提交中…" : "确认打回"),
            h("button", { type: "button", disabled: busy, onClick: () => setDraft(null) }, "取消"))) : null);
}

export { ReviewActions };
