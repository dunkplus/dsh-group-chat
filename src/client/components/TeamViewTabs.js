// 负责四视图导航、键盘切换和本地记忆，不发请求。
import { h } from "../runtime.js";
import { readPanelPreference, writePanelPreference } from "../appearance.js";

const TEAM_VIEWS = [["chat", "群聊"], ["studio", "Live Studio"], ["board", "任务看板"], ["recap", "战报复盘"]];
const TEAM_VIEW_PREF = "dev-team-chat.view";

function initialTeamView() {
    const view = readPanelPreference(TEAM_VIEW_PREF);
    return TEAM_VIEWS.some(([id]) => id === view) ? view : "chat";
}

function saveTeamView(view) {
    writePanelPreference(TEAM_VIEW_PREF, view);
}

function TeamViewTabs({ prefix, view, onChange }) {
    const onKeyDown = (event, index) => {
        const end = TEAM_VIEWS.length - 1;
        const delta = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
        const next = event.key === "Home" ? 0 : event.key === "End" ? end : (index + delta + end + 1) % (end + 1);
        if (next === index || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        onChange(TEAM_VIEWS[next][0]);
        event.currentTarget.parentElement?.querySelectorAll('[role="tab"]')[next]?.focus();
    };
    return h("div", { className: "dtc-view-tabs", role: "tablist", "aria-label": "群聊工作区视图" },
        TEAM_VIEWS.map(([id, label], index) => h("button", {
            key: id, id: `${prefix}-tab-${id}`, type: "button", role: "tab", tabIndex: id === view ? 0 : -1,
            "aria-selected": id === view, "aria-controls": `${prefix}-panel-${id}`,
            onClick: () => onChange(id), onKeyDown: (event) => onKeyDown(event, index),
        }, label)));
}

function TeamViewPanel({ prefix, view, children }) {
    return TEAM_VIEWS.map(([id]) => h("div", {
        key: id, id: `${prefix}-panel-${id}`, className: "dtc-view-panel", "data-view": id,
        role: "tabpanel", "aria-labelledby": `${prefix}-tab-${id}`, hidden: id !== view, tabIndex: id === view ? 0 : undefined,
    }, id === view ? children : null));
}

export { TeamViewTabs, TeamViewPanel, initialTeamView, saveTeamView };
