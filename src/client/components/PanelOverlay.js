// 提供主题内表单和抽屉共用的遮罩、关闭键及焦点管理。
import { React, h } from "../runtime.js";

function PanelOverlay({ title, close, busy = false, drawer = false, children }) {
    const labelId = React.useId();
    const surface = React.useRef(null);
    React.useLayoutEffect(() => {
        const previous = document.activeElement;
        surface.current?.querySelector("[data-dtc-initial-focus]")?.focus();
        return () => { if (previous?.isConnected) previous.focus?.(); };
    }, []);
    const onKeyDown = (event) => {
        if (event.key === "Escape") {
            event.stopPropagation();
            event.preventDefault();
            if (!busy) close();
        }
        if (event.key !== "Tab") return;
        const controls = [...(surface.current?.querySelectorAll("button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), summary, [tabindex='0']") ?? [])];
        const first = controls[0];
        const last = controls.at(-1);
        const active = document.activeElement;
        if (controls.length === 0 || (event.shiftKey ? active === first : active === last)) {
            event.preventDefault();
            (event.shiftKey ? last : first)?.focus();
        }
    };
    return h("div", { className: `dtc-modal-overlay${drawer ? " dtc-drawer-overlay" : ""}`, onClick: (event) => {
        if (event.target === event.currentTarget && !busy) close();
    } },
    h("section", {
        className: drawer ? "dtc-drawer" : "dtc-modal-box", ref: surface, role: "dialog", "aria-modal": true,
        "aria-labelledby": labelId, onKeyDown,
    }, h("header", { className: "dtc-overlay-heading" },
        h("h3", { id: labelId }, title),
        h("button", { type: "button", "data-dtc-initial-focus": true, disabled: busy, onClick: close }, "关闭")), children));
}

export { PanelOverlay };
