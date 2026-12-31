// 显示队长连线、任务快照指标与主题选择。
import { h } from "../runtime.js";
import { DTC_THEMES } from "../appearance.js";

function ThemePicker({ theme, onChange }) {
    return h("label", { className: "dtc-theme-picker" }, "主题",
        h("select", { value: theme, onChange: (event) => onChange(event.target.value) },
            DTC_THEMES.map((option) => h("option", { key: option.id, value: option.id }, option.label))));
}

function CommandMetric({ label, value, art, alert = false }) {
    return h("div", { className: "dtc-kpi", "data-alert": alert ? "true" : undefined },
        h("div", { className: "dtc-kpi-label" }, alert ? h("span", { className: "dtc-alert-dot", "aria-hidden": true }) : null, label),
        h("div", { className: "dtc-kpi-value" }, art, value));
}

function CommandDeck({ team, metrics, collapsed, onToggle }) {
    const ratio = metrics.total === 0 ? 0 : metrics.done / metrics.total;
    return h("section", { className: "dtc-command", "aria-label": "团队指挥台" },
        h("div", { className: "dtc-command-head" },
            h("div", { className: "dtc-command-identity" },
                h("strong", { className: "dtc-team-name", title: team.name }, team.name),
                h("span", {
                    className: "dtc-captain",
                    title: team.captainOnline ? "队长会话存活：群消息会被即时处理" : "队长会话不在线：群消息只记账，不投递",
                }, h("span", { className: `dtc-dot${team.captainOnline ? " online" : ""}`, "aria-hidden": true }),
                `Leader ${team.captainOnline ? "在线" : "离线"}`)),
            h("button", { type: "button", onClick: onToggle, "aria-expanded": !collapsed }, collapsed ? "展开指挥台" : "收起指挥台")),
        collapsed ? null : h("div", { className: "dtc-kpis" },
            h(CommandMetric, {
                label: "任务进度",
                value: `${metrics.done}/${metrics.total}`,
                art: h("span", { className: "dtc-progress-ring", style: { "--dtc-progress": `${ratio * 100}%` }, "aria-hidden": true }),
            }),
            h(CommandMetric, { label: "活跃成员", value: metrics.activeCount }),
            h(CommandMetric, { label: "待验收", value: metrics.pending.length, alert: metrics.pending.length > 0 }),
            h(CommandMetric, { label: "队列深度", value: metrics.queued })));
}

export { ThemePicker, CommandDeck };
