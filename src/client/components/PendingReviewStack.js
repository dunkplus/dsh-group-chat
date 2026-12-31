// 在聊天流上方呈现当前待审卡；多张用静态透视叠层，详情按需展开。
import { React, h } from "../runtime.js";
import { pendingReviewIndex, pendingReviewShortcut, reportSections, stepPendingReview } from "../chatModel.js";
import { ReportCard } from "./ChatMessage.js";

function PendingReviewStack({ pending, onJump, reportActions, overlayOpen }) {
    const [selection, setSelection] = React.useState({ id: null, expanded: false });
    const stackRef = React.useRef(null);
    const reviewShortcutRef = React.useRef(null);
    const count = pending.length;
    const step = React.useCallback((direction) => setSelection((current) => stepPendingReview(pending, current, direction)), [pending]);

    React.useLayoutEffect(() => {
        if (count === 0) return;
        const onKeyDown = (event) => {
            const shortcut = pendingReviewShortcut(event, { count, overlayOpen });
            if (shortcut === null || !stackRef.current?.getClientRects().length) return;
            // 宿主弹窗与群聊内的非模态下拉同样优先处理键盘。
            const popups = document.querySelectorAll('dialog[open], [aria-modal="true"], .dtc-member-filter[open], .dtc-mentions');
            if ([...popups].some((popup) => popup.getClientRects().length > 0)) return;
            if (shortcut === "next" || shortcut === "previous") {
                step(shortcut === "next" ? 1 : -1);
                event.preventDefault();
            }
            else if (reviewShortcutRef.current?.[shortcut]()) {
                event.preventDefault();
            }
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [count, overlayOpen, step]);

    if (count === 0) return null;
    const index = pendingReviewIndex(pending, selection.id);
    const task = pending[index];
    const multiple = count > 1;
    const expanded = selection.id === task.id && selection.expanded;
    return h("section", { ref: stackRef, className: "dtc-review-stack", "data-stacked": multiple ? "true" : undefined, "aria-label": "待验收汇报" },
        h("div", { className: "dtc-review-stack-top" },
            h("strong", null, `待你拍板 · ${count} 项`),
            multiple ? h("div", { className: "dtc-detail-row", "aria-label": "切换待审汇报" },
                h("button", { type: "button", onClick: () => step(-1), "aria-label": "上一份待审汇报", "aria-keyshortcuts": "K", title: "上一份（K）" }, "‹"),
                h("span", { "aria-live": "polite" }, `${index + 1}/${count}`),
                h("button", { type: "button", onClick: () => step(1), "aria-label": "下一份待审汇报", "aria-keyshortcuts": "J", title: "下一份（J）" }, "›")) : null,
            h("button", { type: "button", "aria-expanded": expanded, onClick: () => setSelection({ id: task.id, expanded: !expanded }) }, expanded ? "收起详情" : "展开详情"),
            expanded ? h("button", { type: "button", onClick: () => onJump(task.id) }, "定位到汇报") : null),
        h("div", { className: "dtc-review-stage" },
            multiple ? h("span", { "aria-hidden": true, className: "dtc-review-layer dtc-review-layer--near" }) : null,
            count > 2 ? h("span", { "aria-hidden": true, className: "dtc-review-layer dtc-review-layer--far" }) : null,
            h("div", { className: "dtc-review-front" }, h(ReportCard, {
                key: `${task.id}:${task.reportedAt ?? ""}`, task, sections: expanded ? reportSections(task.summary ?? "") : null, compact: !expanded, ...reportActions, reviewShortcutRef,
            }))));
}

export { PendingReviewStack };
