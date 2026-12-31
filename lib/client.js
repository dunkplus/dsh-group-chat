// 自动生成：请编辑 src/client/，再运行 npm run build:client。
window.__ModuleLoader__.load({
    id: "@dunkplus/dsh-dev-team-chat",
    factory: (require) => {
        var module = { exports: {} };
        var exports = module.exports;

// 从宿主取得 React，提供统一的元素创建入口。
var React = require("react");
var h = React.createElement;

// 集中定义群聊页签标识、接口路径和空模型目录。
var TAB_ID = "@dunkplus/dsh-dev-team-chat/activity";
var TAB_KIND = "dev-team-chat";
var STATE_URL = "/plugins/dev-team-chat/state";
var CHAT_URL = "/plugins/dev-team-chat/chat";
var SEND_URL = "/plugins/dev-team-chat/send";
var MODEL_URL = "/plugins/dev-team-chat/member/model";
var SESSIONS_URL = "/plugins/dev-team-chat/sessions";
var ROLES_URL = "/plugins/dev-team-chat/roles";
var EMPTY_SNAPSHOT = { status: "idle", groups: [], failures: [] };
const PANEL_BASE = "/plugins/dev-team-chat";
const TASK_STALL_MINUTES = 20;
const PANEL_AWAY_MINUTES = 5;

// 使用已有主题令牌布置四视图、接力图与面板内的庆祝反馈。
const VIEW_CSS = `
.dtc-root .dtc-view-tabs {
    flex: none; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--dtc-s1);
    margin: 0 var(--dtc-s3) var(--dtc-s2); padding: var(--dtc-s1);
    border-radius: var(--dtc-radius); border: var(--dtc-border-width) solid var(--dtc-border); background: var(--dtc-panel);
}
.dtc-root .dtc-view-tabs button { min-height: 32px; padding-inline: 2px; background: transparent; border-color: transparent; font-size: 11px; line-height: 1.3; overflow-wrap: anywhere; }
.dtc-root .dtc-view-tabs button[aria-selected="true"] { color: var(--dtc-on-accent); background: var(--dtc-accent); border-color: var(--dtc-accent); font-weight: 700; }
.dtc-root .dtc-view-panel { flex: none; min-width: 0; }
.dtc-root .dtc-view-panel[data-view="chat"] { display: flex; flex-direction: column; flex: 1 1 0; min-height: 0; }
.dtc-root .dtc-view-panel[hidden] { display: none; }
.dtc-root .dtc-view-panel:focus-visible { outline: 2px solid var(--dtc-accent); outline-offset: -2px; }
.dtc-root .dtc-view-content { display: grid; gap: var(--dtc-s2); margin: 0 var(--dtc-s3) var(--dtc-s3); }
.dtc-root .dtc-view-block {
    min-width: 0; display: grid; gap: var(--dtc-s2); padding: var(--dtc-s2);
    border-radius: var(--dtc-radius); border: var(--dtc-border-width) solid var(--dtc-border); background: var(--dtc-panel);
}
.dtc-root .dtc-view-heading { display: flex; align-items: center; justify-content: space-between; gap: var(--dtc-s1); flex-wrap: wrap; }
.dtc-root .dtc-view-heading h3 { margin: 0; font: 700 14px/1.35 var(--dtc-title-font); }
.dtc-root .dtc-view-caption, .dtc-root .dtc-view-empty { margin: 0; color: var(--dtc-muted); font-size: 11px; overflow-wrap: anywhere; }
.dtc-root .dtc-view-empty { padding: var(--dtc-s2); border: 1px dashed var(--dtc-border); border-radius: var(--dtc-control-radius); text-align: center; }

.dtc-root :is(.dtc-studio-desk, .dtc-board-lane, .dtc-board-card, .dtc-relay-node) { --dtc-work-tone: var(--dtc-border-strong); }
.dtc-root :is([data-state="active"], [data-status="active"]) { --dtc-work-tone: var(--dtc-active-a); }
.dtc-root :is([data-state="reported"], [data-status="reported"]) { --dtc-work-tone: var(--dtc-reported); }
.dtc-root :is([data-state="queued"], [data-status="queued"]) { --dtc-work-tone: var(--dtc-warn); }
.dtc-root [data-status="done"] { --dtc-work-tone: var(--dtc-online); }

.dtc-root .dtc-studio-floor {
    position: relative; min-width: 0; overflow: hidden; background-color: var(--dtc-bg);
    border: 1px solid var(--dtc-border); border-radius: var(--dtc-radius);
    background-image: radial-gradient(ellipse at 50% 0, var(--dtc-halo, transparent), transparent 65%),
        linear-gradient(90deg, var(--dtc-border) 1px, transparent 1px),
        linear-gradient(var(--dtc-border) 1px, transparent 1px);
    background-size: auto, 24px 24px, 24px 24px;
}
.dtc-root :is(.dtc-studio-wiring, .dtc-studio-desks) { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; padding: 0; list-style: none; }
.dtc-root .dtc-studio-desk {
    position: absolute; width: 29%; max-width: 116px; min-height: 70px; transform: translate(-50%, -50%);
    display: grid; place-items: center; align-content: center; gap: 3px; padding: var(--dtc-s1);
    border: var(--dtc-border-width) solid var(--dtc-border); border-block-end: 3px solid var(--dtc-work-tone);
    border-radius: var(--dtc-control-radius); background: var(--dtc-surface); box-shadow: 0 3px 9px var(--dtc-shadow-tone);
}
.dtc-root .dtc-studio-desk[data-captain][data-state="idle"] { --dtc-work-tone: var(--dtc-online); background: var(--dtc-leader-bg); }
.dtc-root .dtc-studio-desk:is([data-state="offline"], [data-state="removed"]) { border-block-end-style: dashed; color: var(--dtc-muted); }
.dtc-root .dtc-studio-desk:is([data-state="offline"], [data-state="removed"]) .dtc-avatar { filter: grayscale(1); }
.dtc-root .dtc-studio-desk[data-highlight] { outline: 2px solid var(--dtc-accent); outline-offset: 2px; background: var(--dtc-accent-soft); z-index: 1; }
.dtc-root .dtc-desk-name { display: block; width: 100%; font-size: 12px; text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dtc-root .dtc-desk-status { display: inline-flex; align-items: center; gap: 3px; color: var(--dtc-muted); font-size: 10px; white-space: nowrap; }
.dtc-root .dtc-desk-signal { width: 6px; height: 6px; border-radius: 50%; background: currentColor; color: var(--dtc-work-tone); }
.dtc-root [data-state="active"] > .dtc-desk-status .dtc-desk-signal { animation: dtc-breathe .8s ease-in-out infinite alternate; }
.dtc-root [data-state="reported"] > .dtc-desk-status .dtc-desk-signal { animation: dtc-breathe 1.8s ease-in-out infinite alternate; }
.dtc-root .dtc-studio-wiring g[data-state="active"] { color: var(--dtc-active-a); --dtc-wire-width: 3px; --dtc-wire-alpha: .94; --dtc-wire-speed: 1.05s; }
.dtc-root .dtc-studio-wiring g[data-state="reported"] { color: var(--dtc-reported); --dtc-wire-width: 2px; --dtc-wire-alpha: .65; --dtc-wire-speed: 1.8s; }
.dtc-root .dtc-studio-wiring g[data-highlight] { --dtc-wire-alpha: 1; }
.dtc-root .dtc-studio-wiring path { fill: none; stroke: currentColor; stroke-width: var(--dtc-wire-width); stroke-linecap: round; }
.dtc-root .dtc-studio-wire-base { opacity: .22; }
.dtc-root .dtc-studio-wire-beam { opacity: var(--dtc-wire-alpha); stroke-dasharray: 8 12; animation: dtc-wire-flow var(--dtc-wire-speed) linear infinite; }
@keyframes dtc-wire-flow { to { stroke-dashoffset: -40; } }
.dtc-root .dtc-live-studio[data-still] :is(.dtc-studio-wire-beam, .dtc-desk-signal),
.dtc-root .dtc-live-studio[data-still] .dtc-avatar::before { animation: none; }
@media (prefers-reduced-motion: reduce) {
    .dtc-root .dtc-live-studio .dtc-studio-wire-beam, .dtc-root .dtc-live-studio .dtc-desk-status .dtc-desk-signal { animation: none; }
}

.dtc-root .dtc-timeline-controls { display: grid; gap: var(--dtc-s1); }
.dtc-root .dtc-timeline-top { display: flex; align-items: center; flex-wrap: wrap; gap: var(--dtc-s1) var(--dtc-s2); }
.dtc-root .dtc-timeline-top button { min-height: 28px; }
.dtc-root .dtc-timeline-controls input[type="range"] { width: 100%; margin: 0; padding: 0; accent-color: var(--dtc-accent); cursor: pointer; }
.dtc-root .dtc-timeline-limits { display: flex; justify-content: space-between; gap: var(--dtc-s1); }
.dtc-root .dtc-studio-timeline time { font: 11px var(--dtc-mono); color: var(--dtc-muted); }
.dtc-root .dtc-timeline-events { display: grid; gap: var(--dtc-s1); padding: 0; margin: var(--dtc-s1) 0 0; list-style: none; }
.dtc-root .dtc-timeline-events button {
    display: flex; flex-wrap: wrap; align-items: baseline; gap: 3px var(--dtc-s1); width: 100%; min-height: 30px; text-align: start;
    background: var(--dtc-surface); font-size: 11px; overflow-wrap: anywhere;
}
.dtc-root .dtc-timeline-events button[aria-current] { background: var(--dtc-accent-soft); border-color: var(--dtc-accent); }
.dtc-root .dtc-timeline-text { flex: 1 1 100%; color: var(--dtc-muted); }

.dtc-root .dtc-board-lanes { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr)); gap: var(--dtc-s2); align-items: start; }
.dtc-root .dtc-board-lane { min-width: 0; display: grid; gap: var(--dtc-s1); padding: var(--dtc-s1); border-radius: var(--dtc-control-radius); border: 1px solid var(--dtc-border); border-block-start: 3px solid var(--dtc-work-tone); background: var(--dtc-bg); }
.dtc-root .dtc-board-lane h4 { margin: 0; padding: 2px var(--dtc-s1); display: flex; justify-content: space-between; align-items: center; gap: var(--dtc-s1); font-size: 12px; }
.dtc-root .dtc-board-lane > ul { list-style: none; display: grid; gap: var(--dtc-s1); margin: 0; padding: 0; }
.dtc-root .dtc-board-card { min-width: 0; border: 1px solid var(--dtc-border); border-inline-start: 2px solid var(--dtc-work-tone); border-radius: var(--dtc-control-radius); background: var(--dtc-surface); overflow-wrap: anywhere; }
.dtc-root .dtc-board-card[data-status="cancelled"] { border-inline-start-style: dashed; color: var(--dtc-muted); }
.dtc-root .dtc-board-card summary { position: relative; display: grid; gap: 2px; padding: var(--dtc-s1) calc(var(--dtc-s2) + 9px) var(--dtc-s1) var(--dtc-s2); list-style: none; }
.dtc-root .dtc-board-card summary::-webkit-details-marker { display: none; }
.dtc-root .dtc-board-card summary::after { content: ''; position: absolute; inset-inline-end: var(--dtc-s2); inset-block-start: 9px; width: 5px; height: 5px; border-inline-end: 1px solid var(--dtc-muted); border-block-end: 1px solid var(--dtc-muted); transform: rotate(45deg); }
.dtc-root .dtc-board-card[open] summary::after { transform: rotate(225deg); }
.dtc-root .dtc-board-card summary:hover, .dtc-root .dtc-board-card[open] summary { background: var(--dtc-accent-soft); }
.dtc-root .dtc-board-taskline { display: flex; justify-content: space-between; align-items: baseline; gap: 2px var(--dtc-s1); flex-wrap: wrap; }
.dtc-root .dtc-board-taskid, .dtc-root .dtc-board-taskstatus { color: var(--dtc-muted); font-size: 10px; }
.dtc-root .dtc-board-taskid { font-family: var(--dtc-mono); }
.dtc-root .dtc-board-taskstatus::before { content: ''; display: inline-block; width: 5px; height: 5px; margin-inline-end: 3px; border-radius: 50%; background: var(--dtc-work-tone); vertical-align: .15em; }
.dtc-root .dtc-board-title { font-size: 12px; }
.dtc-root .dtc-board-details { display: grid; gap: var(--dtc-s1); margin: 0; padding: var(--dtc-s2); border-block-start: 1px solid var(--dtc-border); font-size: 11px; }
.dtc-root .dtc-board-details dt { color: var(--dtc-muted); font-weight: 700; }
.dtc-root .dtc-board-details dd { margin: 0; white-space: pre-wrap; }

.dtc-root .dtc-relay-legend { display: flex; flex-wrap: wrap; gap: var(--dtc-s1) var(--dtc-s2); padding: 0; margin: 0; list-style: none; font-size: 11px; }
.dtc-root .dtc-relay-legend li::before { content: ''; display: inline-block; width: 12px; margin-inline-end: 4px; border-block-start: 2px solid var(--dtc-edge-tone); vertical-align: .22em; }
.dtc-root .dtc-relay-legend li[data-kind="relay"]::before { border-block-start-style: dashed; }
.dtc-root :is(.dtc-relay-edge, .dtc-relay-legend li, .dtc-relay-marker)[data-kind="assignment"] { --dtc-edge-tone: var(--dtc-accent); }
.dtc-root :is(.dtc-relay-edge, .dtc-relay-legend li, .dtc-relay-marker)[data-kind="report"] { --dtc-edge-tone: var(--dtc-reported); }
.dtc-root :is(.dtc-relay-edge, .dtc-relay-legend li, .dtc-relay-marker)[data-kind="relay"] { --dtc-edge-tone: var(--dtc-warn); }
.dtc-root .dtc-relay-scroll { min-width: 0; overflow-x: auto; border: 1px solid var(--dtc-border); border-radius: var(--dtc-control-radius); background: var(--dtc-bg); }
.dtc-root .dtc-relay-svg { display: block; width: 100%; min-width: 300px; max-width: none; height: auto; }
.dtc-root .dtc-relay-marker { fill: var(--dtc-edge-tone); }
.dtc-root :is(.dtc-relay-edge, .dtc-relay-node) { cursor: pointer; }
.dtc-root :is(.dtc-relay-edge, .dtc-relay-node)[data-dim] { opacity: .34; }
.dtc-root .dtc-relay-hit { fill: none; stroke: transparent; stroke-width: 16; pointer-events: stroke; }
.dtc-root .dtc-relay-arrow { fill: none; stroke: var(--dtc-edge-tone); stroke-width: 2; pointer-events: none; }
.dtc-root .dtc-relay-edge[data-kind="relay"] .dtc-relay-arrow { stroke-dasharray: 5 3; }
.dtc-root .dtc-relay-edge:is(:hover, :focus-visible, [data-picked]) { opacity: 1; }
.dtc-root .dtc-relay-edge:is(:hover, :focus-visible, [data-picked]) .dtc-relay-arrow { stroke-width: 4; }
.dtc-root .dtc-relay-node circle { fill: var(--dtc-surface); stroke: var(--dtc-work-tone); stroke-width: 2; }
.dtc-root .dtc-relay-node[data-captain] circle { fill: var(--dtc-accent-soft); stroke: var(--dtc-accent); }
.dtc-root .dtc-relay-node path { stroke: var(--dtc-text); }
.dtc-root .dtc-relay-node:is(:hover, :focus-visible, [data-picked]) circle { stroke: var(--dtc-accent); stroke-width: 4; }
.dtc-root :is(.dtc-relay-node, .dtc-relay-edge) text { font-size: 11px; font-weight: 700; fill: var(--dtc-text); stroke: var(--dtc-bg); stroke-width: 4; stroke-linejoin: round; paint-order: stroke; }
.dtc-root .dtc-relay-edge text { font-family: var(--dtc-mono); }
.dtc-root .dtc-relay-selection { display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: var(--dtc-s1) var(--dtc-s2); padding: var(--dtc-s2); border-radius: var(--dtc-control-radius); background: var(--dtc-accent-soft); font-size: 11px; overflow-wrap: anywhere; }
.dtc-root .dtc-relay-selection p { margin: 2px 0 0; color: var(--dtc-muted); }

.dtc-root .dtc-recap-identity { display: grid; gap: var(--dtc-s1); padding: var(--dtc-s2); border-radius: var(--dtc-control-radius); background: var(--dtc-accent-soft); overflow-wrap: anywhere; }
.dtc-root .dtc-recap-copy { margin: 0; white-space: pre-wrap; }
.dtc-root .dtc-view-heading .dtc-recap-export { background: var(--dtc-accent); border-color: var(--dtc-accent); color: var(--dtc-on-accent); }
.dtc-root .dtc-recap-export:hover:not(:disabled) { box-shadow: inset 0 0 0 1px var(--dtc-on-accent); }
.dtc-root .dtc-recap-result { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.dtc-root .dtc-recap-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 82px), 1fr)); gap: var(--dtc-s1); margin: 0; }
.dtc-root .dtc-recap-kpis dd { margin: 0; }
.dtc-root .dtc-recap-rate { display: grid; gap: 2px; padding-inline: var(--dtc-s1); }
.dtc-root .dtc-recap-rate strong { color: var(--dtc-accent); font-variant-numeric: tabular-nums; }
.dtc-root .dtc-recap-rate progress { display: block; width: 100%; height: 8px; border: 0; border-radius: var(--dtc-chip-radius); overflow: hidden; accent-color: var(--dtc-accent); }
.dtc-root .dtc-recap-rate progress::-webkit-progress-bar { background: var(--dtc-control); }
.dtc-root .dtc-recap-rate progress::-webkit-progress-value { background: var(--dtc-accent); }
.dtc-root :is(.dtc-recap-counts, .dtc-recap-list) { padding: 0; margin: 0; list-style: none; gap: var(--dtc-s1); }
.dtc-root .dtc-recap-counts { display: flex; flex-wrap: wrap; }
.dtc-root .dtc-recap-status::before { content: ''; display: inline-block; width: 6px; height: 6px; margin-inline-end: 4px; border-radius: 50%; background: var(--dtc-work-tone, var(--dtc-border-strong)); vertical-align: .13em; }
.dtc-root .dtc-recap-list { display: grid; }
.dtc-root .dtc-recap-member { display: grid; gap: var(--dtc-s1); padding: var(--dtc-s2); border: 1px solid var(--dtc-border); border-radius: var(--dtc-control-radius); background: var(--dtc-surface); overflow-wrap: anywhere; }
.dtc-root .dtc-recap-member[data-removed] { border-style: dashed; }
.dtc-root :is(.dtc-recap-member-head, .dtc-recap-member-stats) { display: flex; align-items: center; flex-wrap: wrap; gap: var(--dtc-s1) var(--dtc-s2); }
.dtc-root .dtc-recap-member-stats { font-size: 11px; font-variant-numeric: tabular-nums; }

.dtc-root .dtc-toolbar .dtc-celebration-toggle[aria-checked="true"] { color: var(--dtc-accent); border-color: var(--dtc-accent); background: var(--dtc-accent-soft); }
.dtc-root .dtc-celebration { position: sticky; inset-block-start: 0; z-index: 8; flex: none; height: 0; pointer-events: none; }
.dtc-root .dtc-celebration-spray { position: absolute; inset: 0 0 auto; height: 188px; overflow: hidden; pointer-events: none; }
.dtc-root .dtc-celebration-spray span {
    position: absolute; top: 48px; left: 50%; width: 6px; height: 10px; border-radius: 2px;
    background: var(--dtc-particle, var(--dtc-accent)); animation: dtc-celebration-pop .95s ease-out both;
}
.dtc-root .dtc-celebration-spray span:nth-child(4n + 2) { --dtc-particle: var(--dtc-online); }
.dtc-root .dtc-celebration-spray span:nth-child(4n + 3) { --dtc-particle: var(--dtc-warn); border-radius: var(--dtc-chip-radius); }
.dtc-root .dtc-celebration-spray span:nth-child(4n + 4) { --dtc-particle: var(--dtc-reported); }
@keyframes dtc-celebration-pop {
    from { opacity: 0; transform: translate3d(0, 0, 0) scale(.5); }
    28% { opacity: .94; transform: translate3d(var(--dtc-spray-mid-x), var(--dtc-spray-mid-y), 0) rotate(45deg); }
    to { opacity: 0; transform: translate3d(var(--dtc-spray-x), var(--dtc-spray-y), 0) rotate(var(--dtc-spray-spin)); }
}
@media (prefers-reduced-motion: reduce) {
    .dtc-root .dtc-celebration { display: none; }
    .dtc-root .dtc-celebration-spray span { animation: none; }
}
`;

// 定义四套主题令牌与群聊布局，负责向宿主页注入作用域内样式。
const CSS = `
/* 布局、语义与配色分开。主题由面板根节点承载，不污染宿主或其他右栏。 */
.dtc-root {
    --dtc-s1: 4px; --dtc-s2: 8px; --dtc-s3: 12px; --dtc-s4: 16px;
    --dtc-font: "Segoe UI", "Microsoft YaHei UI", sans-serif;
    --dtc-title-font: var(--dtc-font);
    --dtc-mono: "Cascadia Mono", Consolas, monospace;
    --dtc-radius: 12px; --dtc-control-radius: 8px; --dtc-chip-radius: 999px;
    --dtc-border-width: 1px;
    --dtc-shadow: 0 8px 24px var(--dtc-shadow-tone);
    --dtc-overlay: rgb(0 0 0 / 55%);
    --dtc-glass: none;
    --dtc-avatar-ink: #fffdf7;
    --dtc-role-start: #54636d; --dtc-role-end: #344250;
    --dtc-pattern: none;
    color-scheme: light dark;
    display: flex; flex-direction: column; height: 100%; min-height: 0; min-width: 0;
    overflow-y: auto;
    color: var(--dtc-text); background: var(--dtc-pattern), var(--dtc-bg);
    font: 13px/1.45 var(--dtc-font);
    scrollbar-color: var(--dtc-border-strong) transparent;
}
.dtc-root, .dtc-root * { box-sizing: border-box; }
/* DSH 把已解析的深浅色投影到 body，不能只依赖操作系统偏好。 */
:where(html[data-ds-theme-source]) .dtc-root { color-scheme: light; }
:where(body[data-ds-dark-theme]) .dtc-root { color-scheme: dark; }

[data-dtc-theme="porcelain"] {
    --dtc-bg: light-dark(#e8eff2, #17242c);
    --dtc-panel: light-dark(rgb(252 254 255 / 76%), rgb(37 54 65 / 76%));
    --dtc-surface: light-dark(#f8fcfd, #253944);
    --dtc-control: light-dark(#f1f8fa, #2b414e);
    --dtc-text: light-dark(#172d38, #e9f5f8);
    --dtc-muted: light-dark(#456171, #b6ccd7);
    --dtc-border: light-dark(#bfd3db, #455e6b);
    --dtc-border-strong: light-dark(#7895a3, #7895a3);
    --dtc-accent: light-dark(#166164, #97e8db);
    --dtc-accent-soft: light-dark(#dcefeb, #254c4d);
    --dtc-on-accent: light-dark(#fffdfb, #103535);
    --dtc-leader-bg: light-dark(#e1f0e8, #29473f);
    --dtc-online: light-dark(#1c744e, #7ce3a3);
    --dtc-reported: light-dark(#73469e, #d4aeff);
    --dtc-warn: light-dark(#855106, #ffcf86);
    --dtc-warn-bg: light-dark(#f9ecd5, #473823);
    --dtc-danger: light-dark(#a82d45, #ff9fae);
    --dtc-danger-bg: light-dark(#ffe7eb, #492d39);
    --dtc-mark: light-dark(#ffe39d, #ffd86e);
    --dtc-mark-text: #362800;
    --dtc-active-a: light-dark(#118977, #65eadb);
    --dtc-active-b: light-dark(#398ed1, #83bbff);
    --dtc-halo: light-dark(rgb(118 206 201 / 46%), rgb(64 163 170 / 26%));
    --dtc-shadow-tone: light-dark(rgb(47 80 95 / 16%), rgb(0 0 0 / 32%));
    --dtc-pattern: radial-gradient(ellipse at 8% 0%, var(--dtc-halo), transparent 62%);
    --dtc-glass: blur(14px);
}
[data-dtc-theme="cyber"] {
    --dtc-bg: #08141b;
    --dtc-panel: rgb(9 31 40 / 88%);
    --dtc-surface: #102931;
    --dtc-control: #102f3a;
    --dtc-text: #e4fffb;
    --dtc-muted: #a2cfd2;
    --dtc-border: #2b5865;
    --dtc-border-strong: #5595a2;
    --dtc-accent: #70f5d6;
    --dtc-accent-soft: #123e3b;
    --dtc-on-accent: #062620;
    --dtc-leader-bg: #1b3929;
    --dtc-online: #9cf974;
    --dtc-reported: #dbb0ff;
    --dtc-warn: #ffce75;
    --dtc-warn-bg: #392e19;
    --dtc-danger: #ffa3a8;
    --dtc-danger-bg: #45252c;
    --dtc-mark: #e9fb79;
    --dtc-mark-text: #253000;
    --dtc-active-a: #4cf0c6;
    --dtc-active-b: #63c9fc;
    --dtc-halo: rgb(25 202 174 / 22%);
    --dtc-grid: rgb(61 196 195 / 13%);
    --dtc-shadow-tone: rgb(0 0 0 / 55%);
    --dtc-pattern: radial-gradient(ellipse at 90% 0%, var(--dtc-halo), transparent 62%),
        repeating-linear-gradient(0deg, var(--dtc-grid) 0 1px, transparent 1px 24px),
        repeating-linear-gradient(90deg, var(--dtc-grid) 0 1px, transparent 1px 24px);
    --dtc-title-font: var(--dtc-mono);
    --dtc-radius: 8px; --dtc-control-radius: 4px;
    --dtc-shadow: 0 0 18px var(--dtc-halo);
}
[data-dtc-theme="pixel"] {
    --dtc-bg: light-dark(#f4e7ce, #30251e);
    --dtc-panel: light-dark(#faecd0, #423126);
    --dtc-surface: light-dark(#fff6df, #503b2e);
    --dtc-control: light-dark(#f7e3bf, #5b4537);
    --dtc-text: light-dark(#39271d, #fff1dc);
    --dtc-muted: light-dark(#624535, #e4c4a4);
    --dtc-border: light-dark(#ad7d58, #93684a);
    --dtc-border-strong: light-dark(#825333, #d5a879);
    --dtc-accent: light-dark(#874121, #ffc185);
    --dtc-accent-soft: light-dark(#f6d7bb, #69422c);
    --dtc-on-accent: light-dark(#fff7e7, #3f200e);
    --dtc-leader-bg: light-dark(#e7ebcb, #454532);
    --dtc-online: light-dark(#4b621f, #c7e187);
    --dtc-reported: light-dark(#77518c, #e4b8ff);
    --dtc-warn: light-dark(#805007, #ffd081);
    --dtc-warn-bg: light-dark(#fbe5aa, #5b4228);
    --dtc-danger: light-dark(#97313c, #ffada8);
    --dtc-danger-bg: light-dark(#f9dbd3, #5b3330);
    --dtc-mark: #f8de91;
    --dtc-mark-text: #3b290b;
    --dtc-active-a: light-dark(#b56723, #ffbb76);
    --dtc-active-b: light-dark(#758749, #b8df83);
    --dtc-grid: light-dark(rgb(143 92 44 / 13%), rgb(241 187 123 / 12%));
    --dtc-shadow-tone: light-dark(#d7b78c, #201610);
    --dtc-pattern: repeating-conic-gradient(var(--dtc-grid) 0% 25%, transparent 0% 50%) 0 0 / 8px 8px;
    --dtc-title-font: var(--dtc-mono);
    --dtc-radius: 0px; --dtc-control-radius: 0px; --dtc-chip-radius: 2px; --dtc-border-width: 2px;
    --dtc-shadow: 2px 2px 0 var(--dtc-shadow-tone);
}
[data-dtc-theme="zen"] {
    --dtc-bg: light-dark(#f5f3ed, #252420);
    --dtc-panel: light-dark(#faf8f2, #2f2e29);
    --dtc-surface: light-dark(#fffdf8, #36352f);
    --dtc-control: light-dark(#f1eee6, #403f37);
    --dtc-text: light-dark(#252923, #f4f3e9);
    --dtc-muted: light-dark(#535a50, #cecec1);
    --dtc-border: light-dark(#cbcbbd, #68675b);
    --dtc-border-strong: light-dark(#858775, #908f81);
    --dtc-accent: light-dark(#3e583c, #c9d9b0);
    --dtc-accent-soft: light-dark(#e8ede0, #464f3d);
    --dtc-on-accent: light-dark(#fffef6, #283122);
    --dtc-leader-bg: light-dark(#eaf0e6, #3c483a);
    --dtc-online: light-dark(#3a6641, #b5d9a6);
    --dtc-reported: light-dark(#6c4e83, #d8b9ec);
    --dtc-warn: light-dark(#754f20, #ecd2a5);
    --dtc-warn-bg: light-dark(#f5eedc, #4a4032);
    --dtc-danger: light-dark(#8e323a, #f9b5b6);
    --dtc-danger-bg: light-dark(#f7e6e3, #4d3533);
    --dtc-mark: #f0df9e;
    --dtc-mark-text: #332810;
    --dtc-active-a: light-dark(#657d58, #bfd395);
    --dtc-active-b: light-dark(#4d795f, #a2d2b8);
    --dtc-shadow-tone: light-dark(rgb(44 46 31 / 12%), rgb(0 0 0 / 30%));
    --dtc-title-font: Georgia, "Microsoft YaHei UI", serif;
    --dtc-radius: 4px; --dtc-control-radius: 4px; --dtc-chip-radius: 4px;
    --dtc-shadow: 0 2px 8px var(--dtc-shadow-tone);
}
/* 赛博始终是暗色；其余皮肤继承宿主或系统深浅设置。 */
.dtc-root[data-dtc-theme="cyber"] { color-scheme: dark; }

.dtc-root :is(button, select, input, textarea, .dtc-picker-trigger) {
    min-width: 0; font: inherit; color: inherit; background: var(--dtc-control);
    border: var(--dtc-border-width) solid var(--dtc-border); border-radius: var(--dtc-control-radius);
    padding: var(--dtc-s1) var(--dtc-s2);
}
.dtc-root :is(button, summary) { cursor: pointer; }
.dtc-root :is(button, summary):hover:not(:disabled) { border-color: var(--dtc-accent); }
.dtc-root :is(button, select):disabled { opacity: .6; cursor: default; }
.dtc-root :is(button, select, input, textarea, summary, article):focus-visible {
    outline: 2px solid var(--dtc-accent); outline-offset: 2px;
}
.dtc-root :is(input, textarea)::placeholder { color: var(--dtc-muted); opacity: 1; }
.dtc-root :is(input, textarea) { caret-color: var(--dtc-accent); }
.dtc-root mark, .dtc-root ::selection { background: var(--dtc-mark); color: var(--dtc-mark-text); }
.dtc-root mark { border-radius: 2px; }
.dtc-root .dtc-muted { color: var(--dtc-muted); }

.dtc-toolbar { display: flex; flex: none; gap: var(--dtc-s1) var(--dtc-s2); align-items: center; flex-wrap: wrap; padding: var(--dtc-s2) var(--dtc-s3); font-size: 12px; }
.dtc-toolbar .dtc-team-picker { flex: 1 1 112px; max-width: 100%; text-overflow: ellipsis; }
.dtc-theme-picker { display: inline-flex; gap: var(--dtc-s1); align-items: center; color: var(--dtc-muted); }
.dtc-theme-picker select { color: var(--dtc-text); max-width: 100%; }
.dtc-banner { flex: none; margin: var(--dtc-s1) var(--dtc-s3); padding: var(--dtc-s1) var(--dtc-s2); border-radius: var(--dtc-control-radius); background: var(--dtc-danger-bg); color: var(--dtc-danger); font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; }
.dtc-stream .dtc-banner { margin-inline: 0; }
.dtc-empty { flex: 1; padding: var(--dtc-s4); text-align: center; color: var(--dtc-muted); align-content: center; line-height: 1.65; }

.dtc-command {
    flex: none; min-width: 0; margin: 0 var(--dtc-s3) var(--dtc-s2); padding: var(--dtc-s2);
    border: var(--dtc-border-width) solid var(--dtc-border); border-radius: var(--dtc-radius);
    background: var(--dtc-panel); box-shadow: var(--dtc-shadow); backdrop-filter: var(--dtc-glass);
}
.dtc-command-head { display: flex; gap: var(--dtc-s2); align-items: flex-start; justify-content: space-between; }
.dtc-command-head button { flex: none; font-size: 11px; }
.dtc-command-identity { min-width: 0; display: flex; flex-wrap: wrap; align-items: center; gap: var(--dtc-s1) var(--dtc-s2); }
.dtc-team-name { min-width: 0; font: 700 15px/1.35 var(--dtc-title-font); overflow-wrap: anywhere; }
.dtc-captain { display: inline-flex; align-items: center; gap: var(--dtc-s1); color: var(--dtc-muted); font-size: 11px; white-space: nowrap; }
.dtc-dot, .dtc-alert-dot { display: inline-block; flex: none; width: 7px; height: 7px; border-radius: 50%; background: var(--dtc-border-strong); }
.dtc-dot.online { background: var(--dtc-online); box-shadow: 0 0 0 3px var(--dtc-accent-soft); }
.dtc-alert-dot { background: var(--dtc-danger); }
.dtc-kpis { display: grid; gap: var(--dtc-s1); grid-template-columns: repeat(auto-fit, minmax(min(100%, 64px), 1fr)); margin-top: var(--dtc-s2); }
.dtc-kpi { min-width: 0; padding: var(--dtc-s1) var(--dtc-s2); background: var(--dtc-surface); border: var(--dtc-border-width) solid var(--dtc-border); border-radius: var(--dtc-control-radius); }
.dtc-kpi[data-alert] { border-color: var(--dtc-danger); }
.dtc-kpi-label { display: flex; align-items: center; gap: var(--dtc-s1); font-size: 11px; color: var(--dtc-muted); }
.dtc-kpi[data-alert] .dtc-kpi-label { color: var(--dtc-danger); }
.dtc-kpi-value { display: flex; align-items: center; gap: var(--dtc-s1); font: 700 15px/1.4 var(--dtc-title-font); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.dtc-progress-ring { display: grid; place-items: center; flex: none; width: 16px; height: 16px; border-radius: 50%; background: conic-gradient(var(--dtc-accent) var(--dtc-progress), var(--dtc-border) 0); }
.dtc-progress-ring::after { content: ""; width: 10px; height: 10px; border-radius: 50%; background: var(--dtc-surface); }

/* 矢量徽章的角色色板独立于主题；光环与文字状态使用同一套语义色。 */
.dtc-avatar[data-role="frontend"] { --dtc-role-start: #0e6685; --dtc-role-end: #19456d; }
.dtc-avatar[data-role="backend"] { --dtc-role-start: #286946; --dtc-role-end: #234739; }
.dtc-avatar[data-role="qa"] { --dtc-role-start: #84611c; --dtc-role-end: #543619; }
.dtc-avatar[data-role="auditor"] { --dtc-role-start: #8a4263; --dtc-role-end: #592b47; }
.dtc-avatar[data-role="docs-writer"] { --dtc-role-start: #8b4c29; --dtc-role-end: #523421; }
.dtc-avatar[data-role="ui-ux"] { --dtc-role-start: #a1364a; --dtc-role-end: #6b2c37; }
.dtc-avatar[data-role="dba"] { --dtc-role-start: #20676b; --dtc-role-end: #244252; }
.dtc-avatar[data-role="devops"] { --dtc-role-start: #315a98; --dtc-role-end: #253661; }
.dtc-avatar[data-role="architect"] { --dtc-role-start: #52672f; --dtc-role-end: #333e23; }
.dtc-avatar { position: relative; display: inline-grid; place-items: center; flex: none; width: 32px; height: 32px; color: var(--dtc-border-strong); }
.dtc-avatar--small { width: 24px; height: 24px; }
.dtc-avatar--tiny { width: 20px; height: 20px; }
.dtc-avatar svg { position: relative; display: block; width: calc(100% - 6px); height: calc(100% - 6px); border-radius: 50%; }
.dtc-avatar::before { content: ""; position: absolute; inset: 0; border: 1px solid currentColor; border-radius: 50%; }
.dtc-avatar[data-activity="active"] { color: var(--dtc-active-a); }
.dtc-avatar[data-activity="active"]::before { border: 0; background: conic-gradient(var(--dtc-active-a), var(--dtc-active-b), transparent, var(--dtc-active-a)); animation: dtc-orbit 2.2s linear infinite, dtc-breathe 1.35s ease-in-out infinite alternate; }
.dtc-avatar[data-activity="reported"] { color: var(--dtc-reported); }
.dtc-avatar[data-activity="reported"]::before { border-width: 2px; animation: dtc-breathe 1.8s ease-in-out infinite alternate; }
.dtc-avatar[data-activity="queued"] { color: var(--dtc-warn); }
.dtc-avatar[data-activity="queued"]::before { border-style: dashed; border-width: 2px; }
@keyframes dtc-orbit { to { transform: rotate(1turn); } }
@keyframes dtc-breathe { from { opacity: .62; } to { opacity: 1; box-shadow: 0 0 6px currentColor; } }
@media (prefers-reduced-motion: reduce) { .dtc-root .dtc-avatar::before { animation: none; } }
.dtc-session-tag, .dtc-fork-tag, .dtc-kind {
    flex: none; display: inline-flex; align-items: center; gap: 2px; padding: 0 var(--dtc-s1);
    font-size: 10px; line-height: 1.5; border-radius: var(--dtc-control-radius); color: var(--dtc-muted); border: 1px solid var(--dtc-border);
}
.dtc-session-tag { color: var(--dtc-accent); background: var(--dtc-accent-soft); }

.dtc-roster { display: flex; flex: none; flex-wrap: wrap; gap: var(--dtc-s1); padding: var(--dtc-s1) var(--dtc-s3) var(--dtc-s2); max-height: 104px; overflow: auto; }
.dtc-root .dtc-chip { display: inline-flex; gap: var(--dtc-s1); align-items: center; max-width: 100%; padding: 2px var(--dtc-s2) 2px var(--dtc-s1); font-size: 12px; border-radius: var(--dtc-chip-radius); }
.dtc-chip[aria-expanded="true"] { border-color: var(--dtc-accent); background: var(--dtc-accent-soft); }
.dtc-chip-name, .dtc-chip .dtc-model { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dtc-chip .dtc-model { color: var(--dtc-muted); font-size: 11px; max-width: 108px; }
.dtc-detail { flex: none; display: flex; flex-direction: column; gap: var(--dtc-s2); margin: 0 var(--dtc-s3) var(--dtc-s2); max-height: min(240px, 36vh); overflow: auto; padding: var(--dtc-s2); border: var(--dtc-border-width) solid var(--dtc-border); border-radius: var(--dtc-radius); background: var(--dtc-surface); font-size: 12px; }
.dtc-detail-row { flex: none; display: flex; gap: var(--dtc-s1) var(--dtc-s2); align-items: center; flex-wrap: wrap; }
.dtc-detail-row select { max-width: min(100%, 230px); }
.dtc-detail-session { margin-inline-start: auto; font-size: 11px; }
.dtc-detail-error { color: var(--dtc-danger); font-size: 11px; overflow-wrap: anywhere; }
.dtc-detail .dtc-tasks { display: grid; gap: var(--dtc-s1); }
.dtc-detail .dtc-task { display: flex; gap: var(--dtc-s1); align-items: baseline; flex-wrap: wrap; }
.dtc-task-summary { font-size: 11px; overflow-wrap: anywhere; }

.dtc-filters { flex: none; min-width: 0; display: grid; gap: var(--dtc-s1); margin: 0 var(--dtc-s3); padding: var(--dtc-s2) 0; border-top: 1px solid var(--dtc-border); font-size: 12px; }
.dtc-filter-types, .dtc-filter-fields { display: flex; flex-wrap: wrap; align-items: center; gap: var(--dtc-s1); min-width: 0; }
.dtc-root .dtc-filter-chip { padding: 2px var(--dtc-s2); border-radius: var(--dtc-chip-radius); }
.dtc-filter-chip[aria-pressed="true"], .dtc-root .dtc-filter-reset { color: var(--dtc-accent); border-color: var(--dtc-accent); background: var(--dtc-accent-soft); }
.dtc-task-filter, .dtc-member-filter { max-width: min(100%, 144px); }
.dtc-filter-fields input { flex: 1 1 72px; }
.dtc-member-filter { min-width: 0; position: relative; z-index: 2; }
.dtc-root .dtc-picker-trigger { display: flex; align-items: center; gap: var(--dtc-s1); list-style: none; }
.dtc-picker-trigger::-webkit-details-marker { display: none; }
.dtc-picker-trigger::after { content: ""; flex: none; width: 6px; height: 6px; margin-inline-start: var(--dtc-s1); border: solid var(--dtc-muted); border-width: 0 1px 1px 0; transform: translateY(-1px) rotate(45deg); }
.dtc-picker-trigger span:not(.dtc-avatar) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dtc-member-options, .dtc-mentions { display: grid; gap: 2px; position: absolute; z-index: 3; max-height: min(192px, 36vh); overflow: auto; padding: var(--dtc-s1); border: var(--dtc-border-width) solid var(--dtc-border-strong); border-radius: var(--dtc-radius); background: var(--dtc-surface); box-shadow: var(--dtc-shadow); }
.dtc-member-options { left: 0; top: calc(100% + 4px); width: min(240px, 85vw); }
.dtc-root .dtc-member-option { display: flex; gap: var(--dtc-s1); align-items: center; min-width: 0; padding: var(--dtc-s1) var(--dtc-s2); border: 1px solid transparent; border-radius: var(--dtc-control-radius); background: transparent; text-align: left; cursor: pointer; }
.dtc-root .dtc-member-option:is(:hover, [aria-pressed="true"], [aria-selected="true"]) { background: var(--dtc-accent-soft); border-color: var(--dtc-accent); }
.dtc-member-option-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.dtc-option-state { color: var(--dtc-muted); font-size: 11px; white-space: nowrap; }

.dtc-stream { flex: 1 1 104px; min-height: 64px; overflow-y: auto; display: flex; flex-direction: column; gap: var(--dtc-s2); padding: var(--dtc-s2) var(--dtc-s3); scroll-padding-block: var(--dtc-s2); }
.dtc-message-group { flex: none; display: flex; flex-direction: column; gap: var(--dtc-s1); min-width: 0; }
.dtc-msg { display: flex; gap: var(--dtc-s2); align-items: flex-start; align-self: flex-start; max-width: min(100%, 68ch); min-width: 0; }
.dtc-msg.user { flex-direction: row-reverse; align-self: flex-end; }
.dtc-msg.system { align-self: center; font-size: 12px; text-align: center; }
.dtc-msg.dtc-continued:not(.system) { margin-inline-start: 40px; max-width: min(calc(100% - 40px), 68ch); }
.dtc-msg.user.dtc-continued { margin-inline-start: 0; margin-inline-end: 40px; }
.dtc-message-body { display: flex; flex-direction: column; min-width: 0; }
.dtc-msg.user .dtc-message-body { align-items: flex-end; }
.dtc-msg.system .dtc-message-body { align-items: center; }
.dtc-meta { display: flex; flex-wrap: wrap; align-items: center; gap: var(--dtc-s1); min-width: 0; color: var(--dtc-muted); font-size: 11px; margin-bottom: 2px; overflow-wrap: anywhere; }
.dtc-meta:empty { display: none; }
.dtc-meta time { font-variant-numeric: tabular-nums; }
.dtc-bubble, .dtc-report-card {
    min-width: 0; max-width: 100%; padding: var(--dtc-s2); border: var(--dtc-border-width) solid var(--dtc-border);
    border-radius: var(--dtc-radius); background: var(--dtc-surface); white-space: pre-wrap; overflow-wrap: anywhere;
}
.dtc-msg.user .dtc-bubble { background: var(--dtc-accent); border-color: var(--dtc-accent); color: var(--dtc-on-accent); }
.dtc-msg.user .dtc-bubble .dtc-expand { color: var(--dtc-on-accent); }
.dtc-msg.leader .dtc-bubble { background: var(--dtc-leader-bg); }
.dtc-msg.system .dtc-bubble { color: var(--dtc-muted); background: var(--dtc-panel); }
.dtc-root .dtc-expand { color: var(--dtc-accent); background: transparent; border: 0; padding-block: 0; text-decoration: underline; text-underline-offset: .15em; font-size: 12px; }
.dtc-root .dtc-jumped { outline: 2px solid var(--dtc-accent); outline-offset: 2px; border-radius: var(--dtc-radius); }
.dtc-archived-report { padding: var(--dtc-s1); }
.dtc-report-card { display: grid; gap: var(--dtc-s2); border-inline-start: 3px solid var(--dtc-reported); }
.dtc-report-heading { display: flex; gap: var(--dtc-s2); align-items: flex-start; font: 700 13px/1.45 var(--dtc-title-font); }
.dtc-report-label { display: block; color: var(--dtc-muted); font-size: 11px; }
.dtc-report-checks ul { margin: var(--dtc-s1) 0 0; padding-inline-start: var(--dtc-s4); }
.dtc-report-checks li + li { margin-top: var(--dtc-s1); }
.dtc-report-checks [data-verdict="pass"]::marker { color: var(--dtc-online); }
.dtc-report-checks [data-verdict="fail"]::marker { color: var(--dtc-danger); }
.dtc-report-checks [data-verdict="warn"]::marker { color: var(--dtc-warn); }
.dtc-file-list { list-style: none; display: flex; flex-wrap: wrap; gap: var(--dtc-s1); margin: var(--dtc-s1) 0 0; padding: 0; }
.dtc-file-chip { min-width: 0; padding: 2px var(--dtc-s1); border: 1px solid var(--dtc-border); border-radius: var(--dtc-control-radius); color: var(--dtc-accent); background: var(--dtc-accent-soft); font: 11px/1.4 var(--dtc-mono); }
.dtc-report-impact, .dtc-report-risk { padding: var(--dtc-s1) var(--dtc-s2); border-inline-start: 2px solid currentColor; border-radius: var(--dtc-control-radius); }
.dtc-report-impact { background: var(--dtc-accent-soft); color: var(--dtc-accent); }
.dtc-report-risk { background: var(--dtc-warn-bg); color: var(--dtc-warn); }
.dtc-report-impact .dtc-report-label, .dtc-report-risk .dtc-report-label { color: inherit; }
.dtc-work-strip { flex: none; display: flex; flex-direction: column; gap: var(--dtc-s1); align-items: flex-start; list-style: none; margin: auto 0 0; padding: 0; }
.dtc-work-item { display: flex; align-items: center; flex-wrap: wrap; gap: var(--dtc-s1); max-width: 100%; padding: 2px var(--dtc-s2) 2px var(--dtc-s1); border: 1px solid var(--dtc-border); border-radius: var(--dtc-chip-radius); background: var(--dtc-panel); color: var(--dtc-muted); font-size: 11px; overflow-wrap: anywhere; }
.dtc-work-time { color: var(--dtc-accent); font: 11px var(--dtc-mono); }

.dtc-composer { flex: none; display: flex; gap: var(--dtc-s2); padding: var(--dtc-s2) var(--dtc-s3) var(--dtc-s3); align-items: flex-end; border-top: 1px solid var(--dtc-border); background: var(--dtc-panel); }
.dtc-composer-input { position: relative; display: flex; flex: 1; min-width: 0; }
.dtc-composer textarea { width: 100%; min-height: 52px; max-height: 130px; resize: vertical; padding: var(--dtc-s2); }
.dtc-composer textarea:focus { border-color: var(--dtc-accent); }
.dtc-mentions { inset-inline: 0; bottom: calc(100% + 4px); z-index: 4; }
.dtc-root .dtc-composer > button, .dtc-root .dtc-modal-actions button:not(.dtc-plain) { flex: none; background: var(--dtc-accent); border-color: var(--dtc-accent); color: var(--dtc-on-accent); padding: var(--dtc-s2) var(--dtc-s3); }
.dtc-root :is(.dtc-composer > button, .dtc-modal-actions button:not(.dtc-plain)):hover:not(:disabled) { box-shadow: inset 0 0 0 1px var(--dtc-on-accent); }

.dtc-modal-overlay { position: fixed; inset: 0; background: var(--dtc-overlay); display: flex; align-items: center; justify-content: center; z-index: 1000; }
.dtc-modal-box { width: min(520px, 92vw); max-height: 82vh; overflow: auto; background: var(--dtc-surface); color: var(--dtc-text); border: var(--dtc-border-width) solid var(--dtc-border); border-radius: var(--dtc-radius); padding: var(--dtc-s4); display: flex; flex-direction: column; gap: var(--dtc-s2); font-size: 13px; box-shadow: var(--dtc-shadow); }
.dtc-modal-box h3 { margin: 0; font-size: 14px; }
.dtc-modal-actions { display: flex; gap: var(--dtc-s2); align-items: center; flex-wrap: wrap; justify-content: flex-end; }
.dtc-root .dtc-modal-actions button:is(.dtc-delete-confirm, .dtc-fire-confirm) { background: var(--dtc-danger-bg); border-color: var(--dtc-danger); color: var(--dtc-danger); }
.dtc-root .dtc-modal-actions button:is(.dtc-delete-confirm, .dtc-fire-confirm):hover:not(:disabled) { box-shadow: inset 0 0 0 1px var(--dtc-danger); }
.dtc-delete-details, .dtc-overlay-heading h3 { overflow-wrap: anywhere; }

/* 闭环操作使用现有主题令牌；待审区只渲染当前可操作的卡片。 */
.dtc-team-actions { flex: none; display: flex; flex-wrap: wrap; gap: var(--dtc-s1); margin: 0 var(--dtc-s3) var(--dtc-s2); font-size: 12px; }
.dtc-notice { min-width: 0; padding: var(--dtc-s1) var(--dtc-s2); border-radius: var(--dtc-control-radius); overflow-wrap: anywhere; }
.dtc-notice[data-tone="success"] { color: var(--dtc-accent); background: var(--dtc-accent-soft); }
.dtc-notice[data-tone="warning"] { color: var(--dtc-warn); background: var(--dtc-warn-bg); }
.dtc-notice[data-tone="error"] { color: var(--dtc-danger); background: var(--dtc-danger-bg); }
.dtc-panel-notice { position: sticky; top: 0; z-index: 5; display: flex; flex: none; align-items: flex-start; justify-content: space-between; gap: var(--dtc-s2); margin: 0 var(--dtc-s3) var(--dtc-s2); border: 1px solid currentColor; font-size: 12px; }
.dtc-root .dtc-panel-notice button { flex: none; padding: 0 var(--dtc-s1); }
.dtc-away, .dtc-archived-note { flex: none; margin: 0 var(--dtc-s3) var(--dtc-s2); font-size: 12px; }
.dtc-away { padding: var(--dtc-s1) var(--dtc-s2); color: var(--dtc-muted); border: 1px solid var(--dtc-border); border-radius: var(--dtc-control-radius); background: var(--dtc-panel); }
.dtc-away p { margin: var(--dtc-s1) 0; }
.dtc-review-stack { flex: none; min-width: 0; margin: 0 var(--dtc-s3) var(--dtc-s2); }
.dtc-review-stack-top { display: flex; align-items: center; flex-wrap: wrap; gap: var(--dtc-s1) var(--dtc-s2); padding-bottom: var(--dtc-s1); font-size: 12px; }
.dtc-review-stack-top > strong { color: var(--dtc-reported); }
.dtc-review-stage { position: relative; isolation: isolate; }
.dtc-review-stack[data-stacked] .dtc-review-stage { perspective: 540px; padding-bottom: 13px; }
.dtc-review-front { position: relative; z-index: 1; max-height: min(200px, 30vh); overflow: auto; border-radius: var(--dtc-radius); }
.dtc-review-layer { position: absolute; inset: 8px 6px auto; height: calc(100% - 20px); transform-origin: bottom; pointer-events: none; border: 1px solid var(--dtc-border-strong); border-radius: var(--dtc-radius); background: var(--dtc-surface); box-shadow: 0 3px 7px var(--dtc-shadow-tone); }
.dtc-review-layer--near { z-index: 0; transform: translate3d(0, 7px, -13px) rotateX(8deg); }
.dtc-review-layer--far { z-index: -1; inset-inline: 12px; transform: translate3d(0, 13px, -28px) rotateX(12deg); }
.dtc-card-excerpt { margin: 0; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.dtc-review-actions { min-width: 0; display: grid; gap: var(--dtc-s2); }
.dtc-review-actions button { font-size: 12px; }
.dtc-revision-form { display: grid; gap: var(--dtc-s1); }
.dtc-revision-form label { display: grid; gap: var(--dtc-s1); }
.dtc-root .dtc-revision-form textarea { width: 100%; resize: vertical; }
.dtc-report-card > .dtc-bubble { padding: 0; border: 0; background: none; }
.dtc-file-list li { min-width: 0; max-width: 100%; }
.dtc-root .dtc-file-chip { max-width: 100%; white-space: normal; overflow-wrap: anywhere; text-align: start; color: var(--dtc-accent); background: var(--dtc-accent-soft); font: 11px/1.4 var(--dtc-mono); }
.dtc-msg.dtc-peer .dtc-bubble { border-inline-start: 3px solid var(--dtc-accent); background: var(--dtc-accent-soft); }
.dtc-msg.dtc-peer .dtc-kind { color: var(--dtc-accent); border-style: dashed; }
.dtc-work-zone { flex: none; display: grid; gap: var(--dtc-s1); margin-top: auto; }
.dtc-stall-hint { color: var(--dtc-warn); }
.dtc-queue-strip { font-size: 12px; color: var(--dtc-muted); }
.dtc-queue-strip[open] > summary { margin-bottom: var(--dtc-s1); }

/* 表单和文件抽屉共用遮罩，内容区独立可滚动。 */
.dtc-overlay-heading { display: flex; justify-content: space-between; align-items: center; gap: var(--dtc-s2); }
.dtc-overlay-heading h3 { margin: 0; font: 700 15px/1.4 var(--dtc-title-font); }
.dtc-panel-form { display: grid; gap: var(--dtc-s2); }
.dtc-panel-form p, .dtc-drawer p { margin: 0; }
.dtc-form-field { min-width: 0; display: grid; gap: var(--dtc-s1); }
.dtc-form-field textarea { resize: vertical; }
.dtc-form-roster { min-inline-size: 0; margin: 0; padding: var(--dtc-s1) var(--dtc-s2) var(--dtc-s2); display: flex; flex-wrap: wrap; gap: var(--dtc-s1) var(--dtc-s2); border: 1px solid var(--dtc-border); border-radius: var(--dtc-control-radius); }
.dtc-form-roster label { display: inline-flex; align-items: center; gap: var(--dtc-s1); }
.dtc-form-roster.dtc-pull-modes { display: grid; }
.dtc-pull-modes input[type="radio"] { flex: none; accent-color: var(--dtc-accent); }
.dtc-root .dtc-drawer-overlay { justify-content: flex-end; }
.dtc-drawer { width: min(560px, 96vw); height: 100%; min-height: 0; display: flex; flex-direction: column; gap: var(--dtc-s2); padding: var(--dtc-s4); background: var(--dtc-surface); color: var(--dtc-text); box-shadow: var(--dtc-shadow); border-inline-start: var(--dtc-border-width) solid var(--dtc-border); }
.dtc-drawer-path { color: var(--dtc-muted); font: 12px/1.4 var(--dtc-mono); overflow-wrap: anywhere; }
.dtc-drawer [aria-pressed="true"] { color: var(--dtc-accent); border-color: var(--dtc-accent); background: var(--dtc-accent-soft); }
.dtc-drawer-error { display: grid; justify-items: start; gap: var(--dtc-s2); }
.dtc-preview-lines { min-height: 0; min-width: 0; flex: 1; overflow: auto; border: 1px solid var(--dtc-border); border-radius: var(--dtc-control-radius); font: 12px/1.5 var(--dtc-mono); }
.dtc-preview-lines:focus-visible { outline: 2px solid var(--dtc-accent); outline-offset: 2px; }
.dtc-preview-line { min-width: max-content; display: grid; grid-template-columns: 5.5rem 1fr; }
.dtc-line-number { text-align: end; padding-inline: var(--dtc-s2); border-inline-end: 1px solid var(--dtc-border); opacity: .85; user-select: none; }
.dtc-preview-line code { padding-inline: var(--dtc-s2); font: inherit; white-space: pre; tab-size: 4; }
.dtc-preview-line[data-diff="meta"] { color: var(--dtc-accent); font-weight: 600; }
.dtc-preview-line[data-diff="add"] { color: var(--dtc-online); background: var(--dtc-accent-soft); }
.dtc-preview-line[data-diff="delete"] { color: var(--dtc-danger); background: var(--dtc-danger-bg); }
`;

function installStyles() {
    if (document.getElementById("dev-team-chat-styles") !== null)
        return;
    var style = document.createElement("style");
    style.id = "dev-team-chat-styles";
    style.textContent = CSS + VIEW_CSS;
    document.head.appendChild(style);
}

// 封装 JSON 请求及服务错误信息。
async function fetchJson(url, init) {
    var response = await fetch(url, init);
    var body = await response.json().catch(() => undefined);
    if (!response.ok) {
        const error = new Error(body?.error !== undefined ? String(body.error) : `HTTP ${response.status}`);
        error.status = response.status;
        error.code = body?.code;
        throw error;
    }
    if (body === undefined || body === null) throw new Error("服务未返回有效 JSON。");
    return body;
}

function panelPost(path, fields) {
    return fetchJson(`${PANEL_BASE}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(fields),
    });
}

function teamPost(row, path, fields) {
    return panelPost(path, { ...fields, workspace: row.workspace, team: row.id });
}

function loadFilePreview(workspace, path, mode, signal) {
    const query = new URLSearchParams({ workspace, path, mode });
    return fetchJson(`${PANEL_BASE}/file-preview?${query}`, { signal });
}

function loadTeamReport(workspace, team, signal) {
    const query = new URLSearchParams({ workspace, team });
    return fetchJson(`${PANEL_BASE}/export?${query}`, { method: "GET", signal });
}

function panelErrorText(error) {
    const message = error?.message ?? String(error);
    return error?.code ? `${message}（${error.code}）` : message;
}

// 提供消息标签、时间格式、会话短标识和成员任务状态判定。
function formatTime(ts) {
    var date = new Date(ts);
    if (Number.isNaN(date.getTime()))
        return "";
    var hh = String(date.getHours()).padStart(2, "0");
    var mm = String(date.getMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
}

var KIND_LABELS = {
    system: "系统",
    user: "我",
    leader: "发言",
    assignment: "派单",
    direct: "追问",
    peer: "互聊",
    report: "汇报",
    review: "验收",
};

function senderLabel(record, memberMap) {
    if (record.from === "user")
        return "我";
    if (record.from === "leader")
        return "👑 Leader";
    if (record.from === "system")
        return "";
    var member = memberMap.get(record.from);
    return member !== undefined ? member.name : String(record.from);
}

function memberWorkState(member, tasks) {
    var owned = (tasks ?? []).filter((task) => task.assignee === member.name);
    if (owned.some((task) => task.status === "active"))
        return "busy";
    if (owned.some((task) => task.status === "reported"))
        return "reported";
    if (owned.some((task) => task.status === "queued"))
        return "busy";
    if (owned.length > 0 && owned.every((task) => task.status === "done"))
        return "done";
    return "";
}

function shortId(id) {
    var text = String(id ?? "");
    return text.length <= 8 ? text : `${text.slice(0, 8)}…`;
}

// 定义皮肤、角色徽章文案与界面偏好的本地存储。
const DTC_THEMES = [
    { id: "porcelain", label: "瓷雾玻璃" },
    { id: "cyber", label: "赛博指挥舱" },
    { id: "pixel", label: "像素工坊" },
    { id: "zen", label: "极简纸感" },
];
const DTC_THEME_KEY = "dev-team-chat.theme";
const DTC_COMMAND_KEY = "dev-team-chat.command-collapsed";

const ROLE_PROFILES = new Map([
    ["frontend", { label: "前端", phrase: "编写界面组件", path: "m8 6-6 6 6 6m8-12 6 6-6 6m-2-15-4 18" }],
    ["backend", { label: "后端", phrase: "拧接口螺丝", path: "m10 2-1 3-3 1-3 1 1 3-1 2 1 2-1 3 3 1 3 1 1 3h4l1-3 3-1 3-1-1-3 1-2-1-2 1-3-3-1-3-1-1-3zm5 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" }],
    ["qa", { label: "测试", phrase: "跑用例", path: "M4 12l5 5L20 6" }],
    ["auditor", { label: "审计", phrase: "逐行抓虫", path: "M12 2l8 4v5c0 5-3 9-8 11-5-2-8-6-8-11V6zm-3 10 2 2 4-4" }],
    ["docs-writer", { label: "文档", phrase: "整理交付笔记", path: "M13 21H5V3h14v6M8 7h7m-7 4h4m-4 4h2m3 4 6-6 2 2-6 6h-2z" }],
    ["ui-ux", { label: "设计", phrase: "打磨界面细节", path: "M12 3a9 9 0 0 0 0 18h1a2 2 0 0 0 1.5-3.3 1.5 1.5 0 0 1 1.1-2.5h1.6A3.8 3.8 0 0 0 21 11.4C21 6.8 17 3 12 3ZM7 11h.01m2-4h.01m4 0h.01m4 3h.01" }],
    ["dba", { label: "数据库", phrase: "检查数据与索引", path: "M20 6c0 2-3.6 3.5-8 3.5S4 8 4 6s3.6-3.5 8-3.5 8 1.5 8 3.5zm0 0v12c0 2-3.6 3.5-8 3.5S4 20 4 18V6m0 6c0 2 3.6 3.5 8 3.5s8-1.5 8-3.5" }],
    ["devops", { label: "运维", phrase: "巡检发布流水线", path: "M10 16l-2-2c1-5 5-10 13-11-1 8-6 12-11 13zm-2-2H4l3-4h3m0 6v4l4-3v-3m-6 5-4 2 1-4m11-6h.01" }],
    ["architect", { label: "架构", phrase: "推演技术方案", path: "M3 21V3l18 18zm5-5v-3l3 3zm-5-5h2m-2-4h2m3 14v-2m4 2v-2" }],
]);
const GENERAL_PROFILE = { label: "协作者", phrase: "处理团队任务", path: "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM4 21a8 6 0 0 1 16 0" };

function roleProfile(role) {
    return ROLE_PROFILES.get(role) ?? GENERAL_PROFILE;
}

function readPanelPreference(key) {
    try {
        return window.localStorage.getItem(key);
    }
    catch {
        return null;
    }
}

function writePanelPreference(key, value) {
    try {
        window.localStorage.setItem(key, value);
    }
    catch {
        // 禁止访问存储时仍可在当前面板切换主题和折叠状态。
    }
}

function initialPanelTheme() {
    const stored = readPanelPreference(DTC_THEME_KEY);
    return DTC_THEMES.some((theme) => theme.id === stored) ? stored : "porcelain";
}

// 从 /state 与 /chat 快照派生状态、汇报、筛选和提及，不发请求。
const CHAT_FILTERS = [
    ["", "全部"], ["assignment", "派单"], ["report", "汇报"],
    ["review", "验收"], ["direct", "直聊"], ["peer", "互聊"], ["system", "系统"],
];
const EMPTY_CHAT_FILTER = { kind: "", member: "", from: "", to: "", task: "", query: "" };
const MEMBER_ACTIVITY_LABELS = { active: "作业中", reported: "待验收", queued: "排队中", idle: "空闲" };
const MEMBER_ACTIVITY_RANK = { active: 3, reported: 2, queued: 1 };

function teamChatMetrics(members, tasks) {
    const roster = new Set(members.map((member) => member.name));
    const activities = new Map();
    const activeTasks = [];
    const activeMembers = new Set();
    const pending = [];
    let done = 0;
    let queued = 0;
    for (const task of tasks) {
        if (task.status === "done") done += 1;
        if (task.status === "queued") queued += 1;
        if (task.status === "reported") pending.push(task);
        if (task.status === "active") {
            activeTasks.push(task);
            if (roster.has(task.assignee)) activeMembers.add(task.assignee);
        }
        const rank = MEMBER_ACTIVITY_RANK[task.status] ?? 0;
        if (rank > (MEMBER_ACTIVITY_RANK[activities.get(task.assignee)] ?? 0)) {
            activities.set(task.assignee, task.status);
        }
    }
    return { activities, activeTasks, activeCount: activeMembers.size, pending, done, total: tasks.length, queued };
}

function pendingReviewIndex(pending, id) {
    return Math.max(0, pending.findIndex((task) => task.id === id));
}

function stepPendingReview(pending, selection, direction) {
    if (pending.length < 2) return selection;
    const index = pendingReviewIndex(pending, selection.id);
    const next = (index + direction + pending.length) % pending.length;
    return { id: pending[next].id, expanded: selection.id === pending[index].id && selection.expanded };
}

// 跳过输入控件、输入法组合和已被宿主处理的按键；长按只允许翻页。
function pendingReviewShortcut(event, { count, overlayOpen }) {
    if (count === 0 || overlayOpen || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return null;
    const target = event.target;
    if (target?.isContentEditable || target?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return null;
    const key = event.key.toLowerCase();
    if (count > 1 && key === "j") return "next";
    if (count > 1 && key === "k") return "previous";
    if (event.repeat) return null;
    if (key === "a") return "accept";
    if (key === "r") return "revise";
    return null;
}

function reviewAvailability(task, onReview, busy, revising) {
    const visible = task.status === "reported" && typeof onReview === "function";
    return { visible, canAccept: visible && !busy && !revising, canRevise: visible && !busy };
}

function chatTimestamp(value) {
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    if (typeof value !== "string" || value === "") return null;
    const timestamp = Date.parse(value);
    return Number.isNaN(timestamp) ? null : timestamp;
}

function taskElapsed(task, now) {
    const start = chatTimestamp(task.dispatchedAt) ?? chatTimestamp(task.createdAt);
    if (start === null) return null;
    const seconds = Math.max(0, Math.floor((now - start) / 1000));
    return `${Math.floor(seconds / 60)}m${String(seconds % 60).padStart(2, "0")}s`;
}

function stalledTaskMinutes(task, now) {
    const start = chatTimestamp(task.dispatchedAt);
    if (task.status !== "active" || start === null) return null;
    const minutes = Math.floor((now - start) / 60_000);
    return minutes >= TASK_STALL_MINUTES ? minutes : null;
}

function recordTaskId(record) {
    if (record.taskId !== undefined && record.taskId !== null) return String(record.taskId);
    if (record.kind !== "report") return "";
    return /^【([^】]+)】/u.exec(String(record.content ?? ""))?.[1] ?? "";
}

// 快照只保存最近一次汇报；不要把新一轮的文件和风险贴到旧消息上。
function currentReportTask(record, task) {
    if (record.kind !== "report") return null;
    if (typeof task?.summary !== "string" || task.summary.trim() === "") return null;
    const prefix = `【${task.id}】`;
    const raw = String(record.content ?? "");
    const summary = raw.startsWith(prefix) ? raw.slice(prefix.length) : raw;
    const sent = chatTimestamp(record.ts);
    const reported = chatTimestamp(task.reportedAt);
    if (sent !== null && reported !== null && sent < reported) return null;
    return summary.trim() === task.summary.trim() ? task : null;
}

// 只识别列表和验收标记；不执行 Markdown/HTML，其他正文保留原顺序。
function reportSections(summary) {
    const sections = [];
    let hasChecks = false;
    for (const raw of summary.split(/\r?\n/u)) {
        const trimmed = raw.trim();
        const bullet = /^(?:[-*+]\s+|\d+[.)、]\s*)(.+)$/u.exec(trimmed);
        const text = bullet?.[1] ?? trimmed;
        const check = /^(✅|❌|⚠\uFE0F?|\[[xX ]\])\s*/u.exec(text);
        const item = bullet !== null || check !== null;
        const verdict = check === null ? "" : /^(✅|\[[xX]\])$/u.test(check[1])
            ? "pass" : check[1] === "❌" ? "fail" : check[1] === "[ ]" ? "" : "warn";
        const type = item ? "checks" : "text";
        const line = item ? { text, verdict } : raw;
        const last = sections.at(-1);
        if (last?.type === type) last.lines.push(line);
        else sections.push({ type, lines: [line] });
        hasChecks ||= item;
    }
    return hasChecks ? sections : null;
}

function chatSearchPattern(query, flags = "iu") {
    return query === "" ? null : new RegExp(query.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"), flags);
}

function matchesChatRecord(record, taskId, assignee, report, filter, pattern, memberMap) {
    if (filter.kind !== "" && record.kind !== filter.kind) return false;
    if (filter.member !== "" && ![record.from, record.to, assignee].includes(filter.member)) return false;
    if (filter.from && filter.from !== record.from) return false;
    if (filter.to && filter.to !== record.to) return false;
    if (filter.task !== "" && taskId !== filter.task) return false;
    if (pattern === null) return true;
    return [record.content, senderLabel(record, memberMap), record.to, KIND_LABELS[record.kind], taskId,
        report?.subject, report?.upstreamImpact, report?.risks, ...(report?.changedPaths ?? [])]
        .some((text) => typeof text === "string" && pattern.test(text));
}

function buildChatGroups(records, filter, taskMap, memberMap) {
    const groups = [];
    const pattern = chatSearchPattern(filter.query.trim());
    let previous = null;
    let group = null;
    records.forEach((record, index) => {
        if (previous?.from !== record.from || previous?.to !== record.to || previous?.kind !== record.kind) group = null;
        previous = record;
        const taskId = recordTaskId(record);
        const linkedTask = taskMap.get(taskId);
        const task = currentReportTask(record, linkedTask);
        const sections = task === null ? null : reportSections(task.summary);
        if (!matchesChatRecord(record, taskId, linkedTask?.assignee, task, filter, pattern, memberMap)) return;
        const item = { key: `message:${record.id ?? index}`, record, task, taskId, sections };
        if (group === null) {
            group = { key: item.key, items: [] };
            groups.push(group);
        }
        group.items.push(item);
    });
    return groups;
}

function chatParticipants(messages, field, selected) {
    return [...new Set([selected, ...messages.map((record) => record[field])].filter(Boolean))];
}

// 仅替换光标所在 @ 词，保留前后草稿；不会把邮箱的 @ 当成提及。
function mentionAtCaret(draft, caret) {
    const before = draft.slice(0, caret);
    const match = /(?:^|\s)@([^\s@]*)$/u.exec(before);
    if (match === null) return null;
    const tail = /^[^\s@]*/u.exec(draft.slice(caret))[0];
    return { start: caret - match[1].length - 1, end: caret + tail.length, query: match[1] };
}

function applyMention(draft, mention, name) {
    const prefix = draft.slice(0, mention.start) + `@${name} `;
    const suffix = draft.slice(mention.end).replace(/^ /u, "");
    return { text: prefix + suffix, caret: prefix.length };
}

// 推导办公室工位、今日事件与逐事件回放，不读取网络或操作页面。
const STUDIO_CAPTAIN_ID = "captain";
const STUDIO_STATES = {
    active: "作业中", reported: "待验收", queued: "排队中", idle: "空闲", offline: "离线", removed: "已移除",
};
const LIVE_STUDIO_REPLAY = { key: null, playing: false };

function studioMemberId(name) {
    return `member:${name}`;
}

function studioNodes(members, activities, captainOnline) {
    const nodes = new Map([[STUDIO_CAPTAIN_ID, {
        id: STUDIO_CAPTAIN_ID, name: "队长", state: captainOnline === false ? "offline" : "idle",
    }]]);
    for (const member of members) {
        if (typeof member?.name !== "string" || member.name === "") continue;
        const id = studioMemberId(member.name);
        // 成员快照不含实时在线位；未创建子会话并不等于离线。
        const state = member.status === "removed" || member.status === "offline"
            ? member.status : activities.get(member.name) ?? "idle";
        nodes.set(id, { id, name: member.name, role: member.role, roleTitle: member.roleTitle, state });
    }
    return [...nodes.values()];
}

function studioFloor(nodes) {
    const width = 396;
    const columns = 3;
    const memberCount = Math.max(0, nodes.length - 1);
    const height = Math.max(124, 106 + Math.ceil(memberCount / columns) * 105);
    const desks = nodes.map((node, index) => {
        if (index === 0) return { ...node, x: width / 2, y: 50 };
        const row = Math.floor((index - 1) / columns);
        const column = (index - 1) % columns;
        const seats = Math.min(columns, memberCount - row * columns);
        return { ...node, x: width * (column + 0.5 + (columns - seats) / 2) / columns, y: 150 + row * 105 };
    });
    return { width, height, desks };
}

function localStudioDay(now) {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    return [start.getTime(), end.getTime()];
}

function studioActorId(name, kind) {
    if (typeof name !== "string" || !name) return null;
    if (kind === "peer") return studioMemberId(name);
    if (name === "leader") return STUDIO_CAPTAIN_ID;
    if (["system", "user", "room"].includes(name)) return null;
    return studioMemberId(name);
}

function studioActorLabel(name, kind) {
    if (kind === "peer") return name || "未知成员";
    if (name === "leader") return "队长";
    if (name === "user") return "我";
    if (name === "system") return "系统";
    if (name === "room") return "群聊";
    return name || "未知";
}

function studioExcerpt(value) {
    const text = String(value ?? "").trim().replace(/\s+/gu, " ");
    return text.length > 160 ? `${text.slice(0, 160)}…` : text;
}

function studioChatEvent(record, index, task) {
    const kind = record.kind;
    const from = studioActorLabel(record.from, kind);
    const to = record.to && record.to !== "room" ? studioActorLabel(record.to, kind) : "";
    const label = kind === "user" || kind === "leader" ? "发言" : KIND_LABELS[kind] ?? "消息";
    const actors = [studioActorId(record.from, kind), studioActorId(record.to, kind)];
    if (task?.assignee) actors.push(studioMemberId(task.assignee));
    return {
        key: `chat:${record.id ?? index}`, ts: chatTimestamp(record.ts), kind, label,
        actor: to ? `${from} → ${to}` : from, actors: [...new Set(actors.filter(Boolean))],
        text: studioExcerpt(record.content) || "（无正文）",
    };
}

function studioTaskEvent(task, phase, ts) {
    return {
        key: `task:${task.id}:${phase}:${ts}`, ts, kind: phase,
        label: phase === "dispatch" ? "开始作业" : "提交汇报",
        actor: task.assignee || "未指定负责人",
        actors: task.assignee ? [STUDIO_CAPTAIN_ID, studioMemberId(task.assignee)] : [STUDIO_CAPTAIN_ID],
        text: `${task.id} · ${studioExcerpt(task.subject) || "未命名任务"}`,
    };
}

function buildStudioEvents(tasks, messages, now) {
    const [start, end] = localStudioDay(now);
    const inDay = (ts) => ts !== null && ts >= start && ts < end;
    const byId = new Map(tasks.filter((task) => task?.id).map((task) => [String(task.id), task]));
    const events = new Map();
    const lastChatReport = new Map();
    messages.forEach((record, index) => {
        if (!record || !inDay(chatTimestamp(record.ts))) return;
        const id = recordTaskId(record);
        const event = studioChatEvent(record, index, byId.get(id));
        events.set(event.key, event);
        if (record.kind === "report" && id) lastChatReport.set(id, Math.max(lastChatReport.get(id) ?? 0, event.ts));
    });
    for (const [id, task] of byId) {
        const dispatched = chatTimestamp(task.dispatchedAt);
        const reported = chatTimestamp(task.reportedAt);
        if (inDay(dispatched)) {
            const event = studioTaskEvent(task, "dispatch", dispatched);
            events.set(event.key, event);
        }
        // 任务快照补齐窗口之外的汇报；同一轮若已在群聊中则不重放两次。
        if (inDay(reported) && (lastChatReport.get(id) ?? -Infinity) < reported) {
            const event = studioTaskEvent(task, "report", reported);
            events.set(event.key, event);
        }
    }
    return [...events.values()].sort((left, right) => left.ts - right.ts);
}

function toggleStudioReplay(replay, events) {
    if (replay.playing) return { ...replay, playing: false };
    if (events.length === 0) return LIVE_STUDIO_REPLAY;
    const index = events.findIndex((event) => event.key === replay.key);
    const nextIndex = index < 0 || index === events.length - 1 ? 0 : index;
    return { key: events[nextIndex].key, playing: nextIndex < events.length - 1 };
}

function stepStudioReplay(replay, events) {
    if (!replay.playing) return replay;
    const index = events.findIndex((event) => event.key === replay.key);
    if (index < 0) return LIVE_STUDIO_REPLAY;
    const next = events[index + 1];
    return next ? { key: next.key, playing: index + 2 < events.length } : { ...replay, playing: false };
}

// 将任务快照分入四条泳道，并按任务阶段计算可读耗时。
const BOARD_LANES = [["queued", "待派 / 排队"], ["active", "作业中"], ["reported", "待验收"], ["done", "完成"]];
const BOARD_STATUS_LABELS = { queued: "排队中", active: "作业中", reported: "待验收", done: "已完成", cancelled: "已撤单" };

function groupBoardTasks(tasks) {
    const lanes = new Map(BOARD_LANES.map(([id]) => [id, []]));
    let unclassified = 0;
    for (const task of tasks) {
        if (!task) continue;
        const lane = lanes.get(task.status === "cancelled" ? "done" : task.status);
        if (lane) lane.push(task);
        else unclassified += 1;
    }
    return { lanes, unclassified };
}

function boardDuration(task, now, dissolvedAt) {
    const archiveTime = chatTimestamp(dissolvedAt);
    const current = archiveTime === null ? now : Math.min(now, archiveTime);
    const reportTime = chatTimestamp(task.reportedAt);
    const closedTime = chatTimestamp(task.closedAt);
    const start = task.status === "queued" ? chatTimestamp(task.createdAt) : chatTimestamp(task.dispatchedAt) ?? chatTimestamp(task.createdAt);
    const stop = task.status === "done" ? reportTime ?? closedTime : task.status === "reported" ? reportTime :
        task.status === "cancelled" ? closedTime : current;
    if (start === null || stop === null) return null;
    return taskElapsed({ dispatchedAt: start }, Math.min(current, stop));
}

// 从团队快照汇总战报指标、成员战绩和任务验收顺序；不读取 DOM 或网络。
const RECAP_STATUS_ORDER = ["queued", "active", "reported", "done", "cancelled"];
const RECAP_STATUS_LABELS = BOARD_STATUS_LABELS;

function recapTaskTime(task) {
    return Math.max(...[task.createdAt, task.dispatchedAt, task.reportedAt, task.closedAt].map((value) => chatTimestamp(value) ?? -Infinity));
}

function recapRevisionCount(value) {
    const count = typeof value === "number" || typeof value === "string" ? Number(value) : 0;
    return Number.isSafeInteger(count) && count > 0 ? count : 0;
}

function compareRecapTasks(left, right) {
    if (left.done !== right.done) return left.done ? -1 : 1;
    if (left.time === right.time) return left.index - right.index;
    return left.done ? left.time - right.time : right.time - left.time;
}

function buildTeamRecap(team) {
    const roster = Array.isArray(team?.members) ? team.members : [];
    const records = Array.isArray(team?.tasks) ? team.tasks : [];
    const counts = { queued: 0, active: 0, reported: 0, done: 0, cancelled: 0 };
    const members = new Map();
    for (const member of roster) {
        if (typeof member?.name !== "string" || member.name === "") continue;
        members.set(member.name, { member, done: 0, revisions: 0, latest: null, latestTime: -Infinity });
    }
    const tasks = [];
    let revisions = 0;
    let unclassified = 0;
    for (const task of records) {
        if (!task || typeof task !== "object" || Array.isArray(task)) continue;
        const done = task.status === "done";
        const activityTime = recapTaskTime(task);
        const time = done ? chatTimestamp(task.closedAt) ?? chatTimestamp(task.reportedAt) ?? Infinity : activityTime;
        const taskRevisions = recapRevisionCount(task.revisionCount);
        const fileCount = Array.isArray(task.changedPaths) ? new Set(task.changedPaths.filter((path) => typeof path === "string" && path.trim() !== "")).size : 0;
        if (Object.hasOwn(counts, task.status)) counts[task.status] += 1;
        else unclassified += 1;
        revisions += taskRevisions;
        tasks.push({ task, done, time, fileCount, index: tasks.length });
        const stats = members.get(task.assignee);
        if (!stats) continue;
        stats.done += Number(done);
        stats.revisions += taskRevisions;
        if (activityTime >= stats.latestTime) {
            stats.latest = task;
            stats.latestTime = activityTime;
        }
    }
    return {
        counts, revisions, unclassified, tasks: tasks.sort(compareRecapTasks), members: [...members.values()],
        activeMembers: [...members.values()].filter(({ member }) => member.status !== "removed").length,
        completion: tasks.length === 0 ? 0 : Math.round(100 * counts.done / tasks.length),
    };
}

function readTeamReport(payload) {
    const filename = payload?.filename;
    const markdown = payload?.markdown;
    // 服务端约定只返回安全的 .md 文件名；不把异常响应或路径写入下载属性。
    if (typeof filename !== "string" || !/^[\p{L}\p{N}_-]+\.md$/u.test(filename) || typeof markdown !== "string" || !markdown.trim()) {
        throw new Error("服务返回的 Markdown 战报无效。");
    }
    return { filename, markdown };
}

// 根据实际群聊契约识别验收通过与新建团队，不读取 DOM、网络或本地存储。
function isAcceptedReview(message) {
    if (message?.kind !== "review") return false;
    if (Object.hasOwn(message, "verdict")) return message.verdict === "accepted";
    const { taskId, content, from } = message;
    // 旧版消息不含 verdict：只接受服务端「通过」分支的精确前缀。
    return from === "leader" && typeof taskId === "string" && taskId.trim() !== ""
        && typeof content === "string" && content.startsWith(`验收通过 ${taskId}「`);
}

function createReviewWatcher() {
    const seen = new Set();
    let initialized = false;
    return (messages) => {
        let accepted = false;
        for (const message of messages) {
            if (message?.kind !== "review" || typeof message.id !== "string" || !message.id.trim() || seen.has(message.id)) continue;
            seen.add(message.id);
            if (initialized && isAcceptedReview(message)) accepted = true;
        }
        // 第一批完整历史只登记，后续同批多个通过合并为一次反馈。
        initialized = true;
        return accepted;
    };
}

function teamCreationIdentity(team) {
    const timestamp = chatTimestamp(team?.createdAt);
    if (timestamp === null || typeof team?.id !== "string" || !team.id || typeof team.captainSessionId !== "string" || !team.captainSessionId) return null;
    // /team/create 响应与 /state 都有这三个字段，前者没有 workspace。
    return { key: JSON.stringify([team.captainSessionId, team.id, timestamp]), timestamp };
}

function createTeamCreationWatcher() {
    const seen = new Set();
    const consumed = new Set();
    let previousFetch = null;
    const consume = (key) => {
        if (consumed.has(key)) return false;
        consumed.add(key);
        return true;
    };
    return {
        confirm(team) {
            const identity = teamCreationIdentity(team);
            return identity !== null && consume(identity.key);
        },
        observe(rows, fetchedAt, sessionId) {
            if (!Number.isFinite(fetchedAt) || fetchedAt <= 0 || fetchedAt < (previousFetch ?? 0)) return false;
            const before = previousFetch;
            previousFetch = fetchedAt;
            let created = false;
            for (const team of rows) {
                const identity = teamCreationIdentity(team);
                if (identity === null || seen.has(identity.key)) continue;
                seen.add(identity.key);
                // 首批历史静默。用上次成功请求的开始时间排除晚发现的旧群；切换群不算建群。
                if (before !== null && team.captainSessionId === sessionId && identity.timestamp >= before && consume(identity.key)) created = true;
            }
            return created;
        },
    };
}

// 管理本地庆祝偏好、短提示音和面板内的轻量彩带，不影响操作结果。
const CELEBRATION_PREF = "dev-team-chat.celebration";
const CELEBRATION_DURATION = 1000;
const CELEBRATION_MOTION = "(prefers-reduced-motion: reduce)";
const CELEBRATION_PARTICLES = Array.from({ length: 18 }, (_, index) => ({
    "--dtc-spray-mid-x": `${(index - 8.5) * 9}px`,
    "--dtc-spray-mid-y": `${(index % 4) * 9 - 24}px`,
    "--dtc-spray-x": `${(index - 8.5) * 15}px`,
    "--dtc-spray-y": `${72 + (index % 6) * 11}px`,
    "--dtc-spray-spin": `${(index % 2 ? 1 : -1) * (160 + index * 13)}deg`,
}));

function useCelebrationMotion() {
    const [reduced, setReduced] = React.useState(() => window.matchMedia?.(CELEBRATION_MOTION).matches === true);
    React.useEffect(() => {
        const query = window.matchMedia?.(CELEBRATION_MOTION);
        if (!query) return;
        const update = () => setReduced(query.matches);
        query.addEventListener?.("change", update);
        update();
        return () => query.removeEventListener?.("change", update);
    }, []);
    return reduced;
}

function unlockCelebrationAudio(audio) {
    try {
        const Audio = window.AudioContext ?? window.webkitAudioContext;
        if (!Audio) return;
        if (audio.current === null || audio.current.state === "closed") audio.current = new Audio();
        if (audio.current.state !== "running") void audio.current.resume().catch(() => undefined);
    }
    catch {
        // 播放受限时仍可显示彩带，不影响派单、建群或验收。
    }
}

function playCelebrationTone(context, kind) {
    if (context?.state !== "running") return;
    try {
        const now = context.currentTime;
        const ends = now + 0.21;
        const oscillator = context.createOscillator();
        const envelope = context.createGain();
        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(kind === "create" ? 550 : 710, now);
        oscillator.frequency.exponentialRampToValueAtTime(980, ends);
        envelope.gain.setValueAtTime(0.001, now);
        envelope.gain.exponentialRampToValueAtTime(0.055, now + 0.025);
        envelope.gain.exponentialRampToValueAtTime(0.001, ends);
        oscillator.connect(envelope);
        envelope.connect(context.destination);
        oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
        oscillator.start(now);
        oscillator.stop(ends);
    }
    catch {
        // AudioContext 可能已关闭、挂起或被宿主限制；不追播旧事件。
    }
}

function clearCelebrationResources(audio, timer) {
    if (timer.current !== undefined) window.clearTimeout(timer.current);
    timer.current = undefined;
    const context = audio.current;
    audio.current = null;
    try {
        if (context && context.state !== "closed") void context.close().catch(() => undefined);
    }
    catch {
        // 不支持关闭的环境也不应影响面板卸载。
    }
}

function useCelebration() {
    const [enabled, setEnabled] = React.useState(() => readPanelPreference(CELEBRATION_PREF) !== "0");
    const [burst, setBurst] = React.useState(0);
    const reduced = useCelebrationMotion();
    const audio = React.useRef(null);
    const timer = React.useRef(undefined);
    const allowed = React.useRef(false);
    const permitted = enabled && !reduced;
    React.useLayoutEffect(() => {
        allowed.current = permitted;
        if (permitted) return;
        clearCelebrationResources(audio, timer);
        setBurst(0);
    }, [permitted]);
    React.useLayoutEffect(() => () => {
        allowed.current = false;
        clearCelebrationResources(audio, timer);
    }, []);
    const unlock = (event) => { if (allowed.current && event.nativeEvent.isTrusted) unlockCelebrationAudio(audio); };
    const celebrate = React.useCallback((kind) => {
        // 异步建群请求完成时也读取最新的开关和系统设置。
        if (!allowed.current || document.visibilityState === "hidden" || window.matchMedia?.(CELEBRATION_MOTION).matches) return;
        if (timer.current !== undefined) window.clearTimeout(timer.current);
        setBurst((current) => current + 1);
        timer.current = window.setTimeout(() => { timer.current = undefined; setBurst(0); }, CELEBRATION_DURATION);
        playCelebrationTone(audio.current, kind);
    }, []);
    const toggle = () => {
        // 开启开关的点击本身也可作为音频解锁手势。
        if (!enabled && !reduced) unlockCelebrationAudio(audio);
        if (enabled) allowed.current = false;
        writePanelPreference(CELEBRATION_PREF, enabled ? "0" : "1");
        setEnabled(!enabled);
    };
    return { enabled, reduced, burst: permitted ? burst : 0, celebrate, toggle, unlock };
}

function useReviewCelebration(chat, celebrate) {
    const [watch] = React.useState(createReviewWatcher);
    React.useEffect(() => {
        if (chat.loaded && chat.error === null && watch(chat.messages)) celebrate("review");
    }, [chat, celebrate, watch]);
}

function useCreationCelebration(state, sessionId, celebrate) {
    const [watch] = React.useState(createTeamCreationWatcher);
    React.useEffect(() => {
        if (state.loaded && state.error === null && watch.observe(state.rows, state.fetchedAt, sessionId)) celebrate("create");
    }, [state, sessionId, watch, celebrate]);
    return (team) => { if (watch.confirm(team)) celebrate("create"); };
}

function CelebrationToggle({ enabled, reduced, toggle }) {
    return h("button", { type: "button", className: "dtc-celebration-toggle", role: "switch", "aria-label": "音效和彩带", "aria-checked": enabled, onClick: toggle,
        title: reduced ? "系统已开启减少动态效果，本面板不播放音效和彩带。" : "设置验收通过和新建群聊时的庆祝效果" },
    `音效/彩带：${enabled ? reduced ? "已降级" : "开" : "关"}`);
}

function CelebrationBurst({ burst }) {
    if (!burst) return null;
    return h("div", { className: "dtc-celebration", "aria-hidden": true },
        h("div", { key: burst, className: "dtc-celebration-spray" }, CELEBRATION_PARTICLES.map((style, index) => h("span", { key: index, style }))));
}

// 按任务编号推导派单、汇报与接力方向，提供接力图的几何坐标。
const RELAY_TYPES = [["assignment", "派单"], ["report", "汇报"], ["relay", "接力（推断）"]];
const relayTaskOrder = new Intl.Collator("en", { numeric: true });

function relayTaskPairs(tasks) {
    const byId = new Map();
    for (const task of tasks) {
        if (!task?.id) continue;
        byId.set(String(task.id), task);
    }
    return [...byId.entries()].sort(([first], [second]) => relayTaskOrder.compare(first, second));
}

function addRelayEdge(edges, kind, from, to, taskId, previousId) {
    const id = JSON.stringify([kind, from, to]);
    if (!edges.has(id)) edges.set(id, { id, kind, from, to, taskIds: [], handoffs: [] });
    const edge = edges.get(id);
    edge.taskIds.push(taskId);
    if (previousId !== undefined) edge.handoffs.push(`${previousId} → ${taskId}`);
}

function followsAcceptance(previous, next) {
    if (previous.status !== "done" || previous.assignee === next.assignee) return false;
    const dispatched = chatTimestamp(next.dispatchedAt);
    if (next.status === "queued" || (next.status === "cancelled" && dispatched === null)) return false;
    const nextTime = dispatched ?? chatTimestamp(next.createdAt);
    const completed = chatTimestamp(previous.closedAt);
    // 流转时间完整时排除先派后验；旧数据只按顺序作弱推断，界面明确标注。
    return completed === null || nextTime === null || completed <= nextTime;
}

function buildRelayEdges(nodes, tasks, messages) {
    const nodeIds = new Set(nodes.map(({ id }) => id));
    const hasMember = (task) => typeof task?.assignee === "string" && nodeIds.has(studioMemberId(task.assignee));
    const ordered = relayTaskPairs(tasks);
    const reports = new Set(messages.filter((message) => message?.kind === "report").map(recordTaskId));
    const edges = new Map();
    ordered.forEach(([id, task], index) => {
        if (!hasMember(task)) return;
        const member = studioMemberId(task.assignee);
        addRelayEdge(edges, "assignment", STUDIO_CAPTAIN_ID, member, id);
        if (task.status === "reported" || task.status === "done" || chatTimestamp(task.reportedAt) !== null || reports.has(id)) {
            addRelayEdge(edges, "report", member, STUDIO_CAPTAIN_ID, id);
        }
        const previous = ordered[index - 1];
        // 保留整个编号顺序，缺负责人的任务不会被跳过并伪连前后工位。
        if (previous && hasMember(previous[1]) && followsAcceptance(previous[1], task)) {
            addRelayEdge(edges, "relay", studioMemberId(previous[1].assignee), member, id, previous[0]);
        }
    });
    return [...edges.values()];
}

function relayLayout(nodes) {
    const ringCapacity = 10;
    const rings = Math.max(1, Math.ceil((nodes.length - 1) / ringCapacity));
    const outer = 122 + (rings - 1) * 102;
    const width = 2 * (outer + 63);
    const height = 2 * (outer + 49);
    const points = nodes.map((node, index) => {
        const cx = width / 2;
        const cy = height / 2;
        if (index === 0) return { ...node, x: cx, y: cy };
        const ring = Math.floor((index - 1) / ringCapacity);
        const count = Math.min(ringCapacity, nodes.length - 1 - ring * ringCapacity);
        const angle = Math.PI / 2 + ((index - 1) % ringCapacity) * 2 * Math.PI / count;
        const radius = 122 + ring * 102;
        return { ...node, x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius };
    });
    return { width, height, points };
}

function relayGeometry(from, to) {
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    if (distance === 0) return null;
    const dx = (to.x - from.x) / distance;
    const dy = (to.y - from.y) / distance;
    const gap = Math.min(22, distance / 3);
    const bend = Math.min(32, distance * 0.32);
    const start = [from.x + dx * gap, from.y + dy * gap];
    const finish = [to.x - dx * gap, to.y - dy * gap];
    const mid = [(from.x + to.x) / 2 - dy * bend, (from.y + to.y) / 2 + dx * bend];
    return { path: `M ${start.join(" ")} Q ${mid.join(" ")} ${finish.join(" ")}`, label: mid.map((value, axis) => (start[axis] + 2 * value + finish[axis]) / 4) };
}

// 定义队伍跟随、会话入群、离开摘要及后端动作反馈的纯逻辑。
const INITIAL_TEAM_SELECTION = { sessionId: null, key: "", manual: false };

function teamPanelKey(team) {
    return `${team.workspace}\u0000${team.id}`;
}

function teamRowIdentity(team) {
    return JSON.stringify([teamPanelKey(team), team.createdAt]);
}

// 无匹配且旧队仍在时继续显示旧队；删除旧队后才改选剩余团队。
function followPanelTeam(rows, sessionId, previous) {
    const selected = rows.find((row) => teamPanelKey(row) === previous.key);
    const manual = sessionId === previous.sessionId && previous.manual && selected !== undefined;
    const mine = sessionId === null ? [] : rows.filter((row) => row.captainSessionId === sessionId);
    const candidates = mine.some((row) => !row.dissolvedAt) ? mine.filter((row) => !row.dissolvedAt) : mine;
    const next = manual || candidates.includes(selected) ? selected : candidates[0] ?? selected ?? (previous.key !== "" ? rows[0] : undefined);
    const key = next === undefined ? "" : teamPanelKey(next);
    return key === previous.key && manual === previous.manual && sessionId === previous.sessionId
        ? previous : { sessionId, key, manual };
}

function isTeamDeletionBlocked(error) {
    return error?.status === 409 && error.code === "team-busy";
}

function canRetireMember(team, member) {
    return Boolean(team && !team.dissolvedAt && member?.status === "active");
}

function activePullMembers(team) {
    return (team.members ?? []).filter((member) => member.status !== "removed");
}

// 消费 /state 的 childSessionId 和 forkedFrom；后端仍负责校验会话别名与并发修改。
function availablePullSessions(sessions, team) {
    const occupied = new Set(activePullMembers(team).flatMap((member) => [member.childSessionId, member.forkedFrom]));
    return sessions.filter((session) => typeof session?.id === "string" && session.id.trim() !== "").map((session) => {
        const unavailable = session.id === team.captainSessionId ? "本群队长" : occupied.has(session.id) ? "已在本队" : "";
        return { ...session, disabled: unavailable !== "", unavailable };
    });
}

function pullSessionFields(team, session, mode = "join") {
    const title = session.title?.trim() || shortId(session.id);
    const taken = new Set(activePullMembers(team).map((member) => member.name));
    let name = title;
    for (let suffix = 2; taken.has(name); suffix += 1) name = `${title} (${suffix})`;
    // 路由允许省略 name，但不允许缺少 role；这是已存在的通用角色兜底。
    return { session: session.id, name, role: "通用协作者", mode };
}

function awayReportCounts(previousSeenAt, now, messages, pending) {
    if (!(previousSeenAt > 0) || now - previousSeenAt < PANEL_AWAY_MINUTES * 60_000) return null;
    const reports = messages.filter((record) => record.kind === "report" && (chatTimestamp(record.ts) ?? 0) > previousSeenAt).length;
    return reports > 0 || pending > 0 ? { reports, pending } : null;
}

function panelOutcome(action, body) {
    if (action === "dispatch") {
        if (body.delivered) return { text: `${body.task?.id ?? "任务"} 已派发。` };
        return { text: `任务已排队，尚未投递。${body.deliveryNote ? ` ${body.deliveryNote}` : ""}`, warning: true };
    }
    if (action === "revision") {
        return body.task?.status === "reported"
            ? { text: body.report || "返工指令未送达，任务仍待验收。", warning: true }
            : { text: "已打回，返工任务已安排。" };
    }
    if (action === "accepted") return { text: body.report || "验收已通过。", warning: body.report?.includes("自动派发失败") ?? false };
    if (action === "ask") {
        if (body.mode === "queue") return { text: "已排队，成员空闲后接收。" };
        if (body.mode === "steer") return { text: "消息已送达成员。" };
        return { text: `成员未接收，消息已记录。${body.mode?.startsWith("offline:") ? ` ${body.mode.slice(8)}` : ""}`, warning: true };
    }
    if (action === "model") {
        const updated = body.updated?.length ?? 0;
        const skipped = body.skipped?.length ?? 0;
        return { text: `已更新 ${updated} 人${skipped ? `，跳过 ${skipped} 名忙碌成员` : ""}。`, warning: skipped > 0 };
    }
    if (action === "cancel") return { text: body.report || "任务已撤单。" };
    if (action === "delete") return { text: body.report || "群聊已删除。" };
    if (action === "fire") return { text: body.report || "成员已退休。" };
    if (action === "pull") {
        const name = body.member?.name ? `「${body.member.name}」` : "所选会话";
        return { text: body.member?.source === "fork" ? `${name}的副本已加入群聊，原会话继续独立运行。` : `${name}的会话本体已加入群聊。` };
    }
    const labels = { create: "群聊已创建。", hire: "成员已加入团队。", saved: "模型设置已保存。" };
    return { text: labels[action] };
}

// 从宿主会话列表选择一个会话，以副本或本体加入当前群聊。
function PullModal({ row, onDone, close, Overlay }) {
    const [sessions, setSessions] = React.useState(null);
    const [loadError, setLoadError] = React.useState(null);
    const [picked, setPicked] = React.useState("");
    const [mode, setMode] = React.useState("join");
    const [busy, setBusy] = React.useState(false);
    const [submitError, setSubmitError] = React.useState(null);
    const lock = React.useRef(false);
    React.useEffect(() => {
        const request = new AbortController();
        const load = async () => {
            try {
                const { sessions: list } = await fetchJson(SESSIONS_URL, { signal: request.signal });
                if (!Array.isArray(list)) throw new Error("服务未返回有效的会话列表。");
                if (!request.signal.aborted) setSessions(list);
            }
            catch (error) {
                if (!request.signal.aborted) setLoadError(`读取会话失败：${panelErrorText(error)}`);
            }
        };
        void load();
        return () => request.abort();
    }, []);
    const options = availablePullSessions(sessions ?? [], row);
    const selected = options.find((session) => session.id === picked && !session.disabled);
    const submit = async (event) => {
        event.preventDefault();
        if (!selected || lock.current) return;
        lock.current = true;
        setBusy(true);
        setSubmitError(null);
        try {
            const result = await teamPost(row, "/member/pull", pullSessionFields(row, selected, mode));
            onDone(result);
        }
        catch (error) {
            setSubmitError(`添加失败：${panelErrorText(error)}`);
        }
        finally {
            lock.current = false;
            setBusy(false);
        }
    };
    const placeholder = loadError ? "会话加载失败" : sessions === null ? "正在读取会话…"
        : options.some((session) => !session.disabled) ? "请选择会话" : "没有可拉入的会话";
    const radio = (value, label) => h("label", null, h("input", {
        type: "radio", name: "mode", value, checked: mode === value, onChange: () => setMode(value),
    }), label);
    return h(Overlay, { title: `拉入会话 · ${row.name}`, close, busy },
        h("form", { className: "dtc-panel-form", onSubmit: submit },
            h("label", { className: "dtc-form-field" }, "当前 DSH 会话", h("select", {
                value: selected?.id ?? "", disabled: busy || options.length === 0, onChange: (event) => setPicked(event.target.value),
            }, h("option", { value: "" }, placeholder), options.map((session) => {
                const title = session.title?.trim();
                const label = title ? `${title} · ${session.id}` : session.id;
                return h("option", { key: session.id, value: session.id, disabled: session.disabled },
                    `${label}${session.unavailable ? `（${session.unavailable}）` : ""}`);
            }))),
            h("fieldset", { className: "dtc-form-roster dtc-pull-modes", disabled: busy }, h("legend", null, "加入方式"),
                radio("fork", "复制进来（副本入团，原会话继续独立运行）"),
                radio("join", "挪用会话本体（原会话直接入团）")),
            loadError || submitError ? h("div", { className: "dtc-notice", "data-tone": "error", role: "alert" }, loadError ?? submitError) : null,
            h("div", { className: "dtc-modal-actions" }, h("button", {
                type: "submit", disabled: busy || !selected,
            }, busy ? "添加中…" : "添加"))));
}

// 订阅宿主当前会话和模型目录，并封装团队/群聊轮询与即时刷新。
const EMPTY_TEAM_STATE = { rows: [], error: null, loaded: false };
const EMPTY_TEAM_CHAT = { messages: [], error: null, loaded: false, fetchedAt: 0 };

// 立即刷新会取代旧请求；轮询正在读取时不启动第二个请求。
function usePanelPolling(fetchSnapshot, initial, interval) {
    const [snapshot, setSnapshot] = React.useState(initial);
    const loader = React.useRef(null);
    const refresh = React.useCallback(() => loader.current?.(), []);
    React.useEffect(() => {
        if (fetchSnapshot === null) return;
        let current;
        const load = async () => {
            current?.abort();
            const request = new AbortController();
            current = request;
            const fetchedAt = Date.now();
            try {
                const data = await fetchSnapshot(request.signal);
                if (request.signal.aborted) return;
                setSnapshot({ owner: fetchSnapshot, ...data, loaded: true, error: null, fetchedAt });
                return data;
            }
            catch (error) {
                if (request.signal.aborted) return;
                setSnapshot((previous) => ({ ...(previous.owner === fetchSnapshot ? previous : initial), owner: fetchSnapshot, loaded: true, error: String(error) }));
            }
            finally {
                if (current === request) current = undefined;
            }
        };
        loader.current = load;
        void load();
        const timer = window.setInterval(() => { if (current === undefined) void load(); }, interval);
        return () => { current?.abort(); loader.current = null; window.clearInterval(timer); };
    }, [fetchSnapshot, initial, interval]);
    return [snapshot.owner === fetchSnapshot ? snapshot : initial, refresh];
}

async function fetchTeamSnapshot(signal) {
    const body = await fetchJson(STATE_URL, { signal });
    const workspaces = [body, ...(body.otherWorkspaces ?? [])];
    const rows = workspaces.flatMap(({ workspace, teams }) => (teams ?? []).map((team) => ({ ...team, workspace })));
    return { rows };
}

function useTeamState() {
    return usePanelPolling(fetchTeamSnapshot, EMPTY_TEAM_STATE, 5000);
}

function useChatTail(workspace, teamId) {
    const load = React.useMemo(() => {
        if (!teamId) return null;
        const query = new URLSearchParams({ team: teamId, workspace, limit: "200" });
        return async (signal) => {
            const { chat } = await fetchJson(`${CHAT_URL}?${query}`, { signal });
            return { messages: Array.isArray(chat) ? chat.filter((record) => record && typeof record === "object" && !Array.isArray(record)) : [] };
        };
    }, [workspace, teamId]);
    return usePanelPolling(load, EMPTY_TEAM_CHAT, 3000);
}

function useMountedSession(sidebarRight) {
    const mounted = sidebarRight?.mounted;
    const getSnapshot = React.useCallback(() => mounted?.getSnapshot?.() ?? null, [mounted]);
    const subscribe = React.useCallback((callback) => mounted?.subscribe?.(callback) ?? (() => {}), [mounted]);
    return React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

function useModelCatalog(modelDirectories, captainSessionId) {
    var directory = React.useMemo(() => {
        if (modelDirectories === undefined || captainSessionId === undefined)
            return undefined;
        try {
            return modelDirectories.directoryFor(captainSessionId);
        }
        catch {
            return undefined;
        }
    }, [modelDirectories, captainSessionId]);
    React.useEffect(() => {
        directory?.load?.().catch(() => undefined);
    }, [directory]);
    var getSnapshot = React.useCallback(() => directory?.store?.getSnapshot?.() ?? EMPTY_SNAPSHOT, [directory]);
    var subscribe = React.useCallback((callback) => {
        if (directory?.store?.subscribe === undefined)
            return () => undefined;
        return directory.store.subscribe(callback);
    }, [directory]);
    return React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

// 面板可见时记录最后读到的群聊时间；重开后只用本地时间戳和消息尾部生成摘要。
function usePanelVisible(root) {
    const [visible, setVisible] = React.useState(false);
    React.useEffect(() => {
        const node = root.current;
        if (!node) return;
        let intersecting = typeof IntersectionObserver === "undefined" && node.getClientRects().length > 0;
        const update = () => setVisible(intersecting && !document.hidden);
        const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(([entry]) => {
            intersecting = entry.isIntersecting;
            update();
        });
        observer?.observe(node);
        document.addEventListener("visibilitychange", update);
        update();
        return () => { observer?.disconnect(); document.removeEventListener("visibilitychange", update); };
    }, [root]);
    return visible;
}

function useAwaySummary(teamKey, root, chat, pending) {
    const visible = usePanelVisible(root);
    const [summary, setSummary] = React.useState(null);
    const visit = React.useRef(null);
    const storageKey = `dev-team-chat.lastSeenAt.${encodeURIComponent(teamKey)}`;
    React.useEffect(() => {
        if (!visible || document.hidden) {
            visit.current = null;
            return;
        }
        if (visit.current === null) {
            visit.current = { startedAt: Date.now(), lastSeenAt: Number(readPanelPreference(storageKey)), evaluated: false };
            setSummary(null);
        }
        const current = visit.current;
        if (!chat.loaded || chat.error !== null || chat.fetchedAt < current.startedAt) return;
        if (!current.evaluated) {
            current.evaluated = true;
            setSummary(awayReportCounts(current.lastSeenAt, current.startedAt, chat.messages, pending));
        }
        if (chat.fetchedAt > Number(readPanelPreference(storageKey))) writePanelPreference(storageKey, String(chat.fetchedAt));
    }, [visible, chat, pending, storageKey]);
    return summary;
}

// 集中管理单个团队的操作反馈和跨卡片的验收锁。
function useTeamInteractions(row, refreshState, refreshChat) {
    const [notice, setNotice] = React.useState(null);
    const [reviewing, setReviewing] = React.useState(new Set());
    const reviewLocks = React.useRef(new Set());
    const refresh = () => Promise.all([refreshState(), refreshChat()]);
    const complete = (action, body) => {
        setNotice(panelOutcome(action, body));
        return refresh();
    };
    const review = async (task, verdict, note) => {
        const locks = reviewLocks.current;
        if (row.dissolvedAt || task.status !== "reported" || locks.has(task.id) || (verdict === "revision" && !note.trim())) return false;
        locks.add(task.id);
        setReviewing(new Set(locks));
        setNotice(null);
        try {
            const body = await teamPost(row, "/task/review", { taskId: task.id, verdict, note });
            await complete(verdict, body);
            return body.task?.status !== "reported";
        }
        catch (error) {
            setNotice({ text: panelErrorText(error), error: true });
            // 并发验收可能已结束；刷新状态，避免用户对过期卡片重复操作。
            if (error?.status === 409) await refreshState();
            return false;
        }
        finally {
            locks.delete(task.id);
            setReviewing(new Set(locks));
        }
    };
    // 连续按键可能早于下一次渲染，此时也要读取同步锁。
    return { notice, dismissNotice: () => setNotice(null), complete, review, isReviewBusy: (id) => reviewing.has(id) || reviewLocks.current.has(id) };
}

// 展示模型路由与思考档选项，向上反馈选择。
function ModelPicker({ catalog, model, provider, reasoningEffort, onChange, disabled }) {
    var groups = catalog.groups ?? [];
    var selectedRoute = null;
    var options = [h("option", { key: "default", value: "" }, "默认（跟随队长）")];
    for (var group of groups) {
        var groupOptions = [];
        for (var candidate of group.models ?? []) {
            var key = `${group.id}|${candidate.id}`;
            groupOptions.push(h("option", { key, value: key }, candidate.name ?? candidate.id));
            if (model !== "" && candidate.id === model && (provider === "" || provider === undefined || provider === group.id))
                selectedRoute = { provider: group.id, model: candidate };
        }
        if (groupOptions.length > 0)
            options.push(h("optgroup", { key: group.id, label: group.name ?? group.id }, groupOptions));
    }
    var selectValue = model === "" || model === undefined || model === null
        ? ""
        : selectedRoute !== null
            ? `${selectedRoute.provider}|${selectedRoute.model.id}`
            : `__missing|${model}`;
    var efforts = selectedRoute?.model?.reasoning?.efforts ?? [];
    var effortOptions = [h("option", { key: "auto", value: "" }, "思考档：默认")];
    for (var effort of efforts)
        effortOptions.push(h("option", { key: effort.id, value: effort.id }, `思考档：${effort.name ?? effort.id}`));
    var handleModel = (event) => {
        var value = event.target.value;
        if (value === "") {
            onChange({ model: "", provider: "", reasoningEffort: "" });
            return;
        }
        var separator = value.indexOf("|");
        var nextProvider = value.slice(0, separator);
        var nextModel = value.slice(separator + 1);
        if (nextProvider === "__missing")
            nextProvider = provider ?? "";
        onChange({ model: nextModel, provider: nextProvider, reasoningEffort: "" });
    };
    return [
        h("div", { className: "dtc-detail-row", key: "model" },
            h("span", null, "模型"),
            h("select", { value: selectValue, onChange: handleModel, disabled: disabled || groups.length === 0 },
                selectValue === `__missing|${model}` && model !== ""
                    ? h("option", { key: "missing", value: selectValue }, `${model}（清单外）`)
                    : null,
                options)),
        h("div", { className: "dtc-detail-row", key: "effort" },
            h("select", {
                value: reasoningEffort ?? "",
                disabled: disabled || efforts.length === 0 || selectValue === "",
                onChange: (event) => onChange({ model, provider, reasoningEffort: event.target.value }),
            }, effortOptions)),
    ];
}

// 渲染角色矢量头像、四态任务光环及本体成员徽章。
function RoleAvatar({ role, activity = "idle", size = "normal" }) {
    const gradientId = `dtc-role-${React.useId().replace(/[^a-zA-Z0-9_-]/gu, "-")}`;
    const roleId = ROLE_PROFILES.has(role) ? role : "general";
    return h("span", {
        className: `dtc-avatar dtc-avatar--${size}`,
        "data-role": roleId,
        "data-activity": activity,
        title: MEMBER_ACTIVITY_LABELS[activity],
        "aria-hidden": true,
    }, h("svg", { viewBox: "0 0 36 36", focusable: false },
        h("defs", null, h("linearGradient", { id: gradientId, x1: "0%", y1: "0%", x2: "100%", y2: "100%" },
            h("stop", { offset: "0%", stopColor: "var(--dtc-role-start)" }),
            h("stop", { offset: "100%", stopColor: "var(--dtc-role-end)" }))),
        h("rect", { x: 0, y: 0, width: 36, height: 36, fill: `url(#${gradientId})` }),
        h("path", { d: roleProfile(role).path, transform: "translate(7 7) scale(.92)", fill: "none", stroke: "var(--dtc-avatar-ink)", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" })));
}

function SessionBadge({ source }) {
    return source === "session" ? h("span", { className: "dtc-session-tag", title: "本体会话", "aria-label": "🔗 本体" },
        h("svg", { viewBox: "0 0 16 16", width: 12, height: 12, fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", "aria-hidden": true },
            h("path", { d: "M6.5 9.5l3-3M5.7 6.1l2.1-2.2a2.8 2.8 0 0 1 4 4L9.6 10M6.4 6l-2.2 2.1a2.8 2.8 0 0 0 4 4l2.1-2.2" })),
        "本体") : null;
}

// 展示成员任务与会话入口，并处理模型配置的编辑与保存。
function MemberDetail({ row, member, activity, modelDirectories, openResource, onSaved, close, onHire, onAsk, onCancel, onFire }) {
    var catalog = useModelCatalog(modelDirectories, row.captainSessionId);
    var draftRef = React.useRef({ model: member.model ?? "", provider: member.provider ?? "", reasoningEffort: member.reasoningEffort ?? "" });
    var [, force] = React.useReducer((count) => count + 1, 0);
    var draft = draftRef.current;
    var [busy, setBusy] = React.useState(false);
    var [error, setError] = React.useState(null);
    var tasks = (row.tasks ?? []).filter((task) => task.assignee === member.name);
    var memberBusy = tasks.some((task) => task.status === "active");
    var save = async () => {
        if (busy || memberBusy) return;
        setBusy(true);
        setError(null);
        try {
            await fetchJson(MODEL_URL, {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({
                    workspace: row.workspace,
                    team: row.id,
                    member: member.name,
                    provider: draft.provider,
                    model: draft.model,
                    reasoningEffort: draft.reasoningEffort,
                }),
            });
            onSaved();
        }
        catch (saveError) {
            setError(String(saveError));
        }
        finally {
            setBusy(false);
        }
    };
    const readOnly = Boolean(row.dissolvedAt);
    return h("div", { className: "dtc-detail" },
        h("div", { className: "dtc-detail-row" },
            h(RoleAvatar, { role: member.role, activity }),
            h("strong", null, `${member.name}`),
            h("span", { className: "dtc-muted" }, member.roleTitle ?? member.role),
            h(SessionBadge, { source: member.source }),
            member.source === "fork"
                ? h("span", { className: "dtc-fork-tag" }, `fork 自 ${shortId(member.forkedFrom)}`)
                : null,
            h("span", { className: "dtc-detail-session dtc-muted" }, member.childSessionId !== undefined ? "子会话已创建" : "尚未派单"),
            h("button", { onClick: close }, "收起")),
        h(ModelPicker, {
            catalog,
            model: draft.model,
            provider: draft.provider,
            reasoningEffort: draft.reasoningEffort,
            disabled: busy || memberBusy || readOnly,
            onChange: (next) => { draftRef.current = next; force(); },
        }),
        h("div", { className: "dtc-detail-row" },
            h("button", { onClick: save, disabled: busy || memberBusy || readOnly }, busy ? "保存中…" : "保存模型设置"),
            onHire ? h("button", { type: "button", onClick: onHire }, "造人") : null,
            onAsk ? h("button", { type: "button", onClick: onAsk }, "催办 / 直聊") : null,
            onFire && canRetireMember(row, member) ? h("button", { type: "button", onClick: onFire }, "退休成员") : null,
            member.childSessionId !== undefined
                ? h("button", {
                    onClick: () => openResource(member.treeParent ?? row.captainSessionId, member.childSessionId),
                }, "打开会话 / 思考过程")
                : null,
            member.lastError !== undefined
                ? h("span", { className: "dtc-detail-error" }, `上次错误：${member.lastError}`)
                : null),
        error !== null ? h("div", { className: "dtc-detail-error" }, error) : null,
        tasks.length > 0
            ? h("div", { className: "dtc-tasks" }, tasks.map((task) => h("div", { className: "dtc-task", key: task.id },
                h("span", { className: "dtc-kind" }, task.status),
                h("span", null, task.subject),
                onCancel && (task.status === "active" || task.status === "queued") ? h("button", { type: "button", onClick: () => onCancel(task) }, "撤单") : null,
                task.summary !== undefined ? h("span", { className: "dtc-task-summary dtc-muted" }, task.summary) : null)))
            : h("div", { className: "dtc-muted" }, "还没有任务记录"));
}

// 显示队长连线、任务快照指标与主题选择。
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

// 提供消息类型、成员、任务与关键词组合筛选。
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

// 保留原来的发送行为，在草稿光标处提供可用键盘操作的成员提及。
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

// 在消息流末端显示真实活跃任务和逐秒更新的作业时间。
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

// 提供主题内表单和抽屉共用的遮罩、关闭键及焦点管理。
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

// 群聊闭环操作表单及不可逆的成员退休、删群确认。
const PANEL_ACTIONS = {
    create: { title: "新建群聊", submit: "创建群聊", path: "/team/create" },
    dispatch: { title: "新任务", submit: "确认派单", path: "/task/dispatch" },
    cancel: { title: "撤单", submit: "确认撤单", path: "/task/cancel" },
    hire: { title: "造人 · 添加成员", submit: "添加成员", path: "/member/hire" },
    fire: { title: "退休成员", submit: "确认退休", path: "/member/fire" },
    model: { title: "全队对齐模型", submit: "确认对齐", path: "/team/model" },
    ask: { title: "催办 / 直聊", submit: "发送给成员", path: "/member/ask" },
};
const EMPTY_MODEL_FIELDS = { provider: "", model: "", reasoningEffort: "" };

function usePanelRoles(enabled) {
    const [request, retry] = React.useReducer((number) => number + 1, 0);
    const [result, setResult] = React.useState(null);
    React.useEffect(() => {
        if (!enabled) return;
        const controller = new AbortController();
        fetchJson(ROLES_URL, { signal: controller.signal }).then((body) => {
            if (!controller.signal.aborted) setResult({ request, roles: body.roles ?? [] });
        }, (error) => {
            if (!controller.signal.aborted) setResult({ request, error });
        });
        return () => controller.abort();
    }, [enabled, request]);
    return { ...(result?.request === request ? result : {}), retry };
}

function ActionTextField({ name, label, required, multiline = false, initial = "", disabled }) {
    return h("label", { className: "dtc-form-field" }, label, h(multiline ? "textarea" : "input", {
        name, required, defaultValue: initial, disabled, rows: multiline ? 3 : undefined,
    }));
}

function RolesStatus({ library }) {
    if (library.error) return h("div", { className: "dtc-notice", "data-tone": "error", role: "alert" },
        `角色加载失败：${panelErrorText(library.error)} `,
        h("button", { type: "button", onClick: library.retry }, "重试"));
    if (!library.roles) return h("div", { className: "dtc-muted", role: "status" }, "正在加载角色…");
    return library.roles.length === 0 ? h("div", { className: "dtc-muted" }, "暂无内置角色。") : null;
}

function ActionRoleFields({ kind, library, defaultRole, busy }) {
    return h(React.Fragment, null, h(RolesStatus, { library }), kind === "create"
        ? library.roles?.length > 0 ? h("fieldset", { className: "dtc-form-roster", disabled: busy }, h("legend", null, "预置成员（可选，成员名使用角色标识）"),
            library.roles.map((role) => h("label", { key: role }, h("input", { type: "checkbox", name: "roles", value: role }), roleProfile(role).label))) : null
        : h("label", { className: "dtc-form-field" }, "角色（必选）", h("select", {
            key: library.roles ? "loaded" : "waiting", name: "role", required: true, disabled: busy || !library.roles?.length,
            defaultValue: library.roles?.includes(defaultRole) ? defaultRole : "",
        }, h("option", { value: "" }, "请选择角色"), library.roles?.map((role) => h("option", { key: role, value: role }, roleProfile(role).label)))));
}

function PanelActionFields({ action, roster, busy, library }) {
    const field = (name, label, options) => h(ActionTextField, { name, label, disabled: busy, ...options });
    if (action.kind === "create") return h(React.Fragment, null,
        field("name", "群聊名称（必填）", { required: true }), field("description", "群聊描述（必填）", { required: true, multiline: true }),
        h(ActionRoleFields, { kind: action.kind, library, busy }));
    if (action.kind === "dispatch") return h(React.Fragment, null,
        h("label", { className: "dtc-form-field" }, "负责人（必选）", h("select", { name: "member", required: true, defaultValue: "", disabled: busy },
            h("option", { value: "" }, "请选择负责人"), roster.map((member) => h("option", { key: member.name, value: member.name }, member.name)))),
        field("subject", "标题（必填）", { required: true }), field("brief", "任务书（必填）", { required: true, multiline: true }),
        field("upstreamSummary", "上游衔接（可选）", { multiline: true }));
    if (action.kind === "hire") return h(React.Fragment, null,
        field("name", "成员名（必填）", { required: true }), h(ActionRoleFields, { kind: action.kind, library, defaultRole: action.role, busy }));
    if (action.kind === "ask") return h(React.Fragment, null,
        h("p", { className: "dtc-muted" }, `发给 ${action.member}`), field("message", "消息（必填）", { required: true, multiline: true, initial: action.message }));
    if (action.kind === "cancel") return h(React.Fragment, null,
        h("p", { className: "dtc-muted" }, `确认撤销 ${action.task.id}「${action.task.subject}」？`), field("reason", "撤销原因（可选）", { multiline: true }));
    if (action.kind === "fire") return h(React.Fragment, null,
        h("p", { className: "dtc-notice", "data-tone": "warning" },
            `确认让「${action.member}」退休？该成员将退出花名册，进行中的任务会自动取消，排队中的任务将保留待改派。退休操作不可撤销。`),
        field("reason", "退休原因（可选）", { multiline: true }));
    return h("p", { className: "dtc-muted" }, "空闲成员将使用所选模型；正在作业的成员会被跳过。选择默认模型会恢复跟随队长。");
}

// 显式组装每个路由的字段；建群不发送 workspace，工作区由宿主按当前队长会话确定。
function collectPanelAction(action, form, modelFields, captainSessionId) {
    const required = (name, label) => {
        const value = String(form.get(name) ?? "").trim();
        if (!value) throw new Error(`请填写${label}。`);
        return value;
    };
    const optional = (name) => String(form.get(name) ?? "").trim() || undefined;
    if (action.kind === "create") return {
        captainSessionId, name: required("name", "群聊名称"), description: required("description", "群聊描述"),
        roster: form.getAll("roles").map((role) => ({ name: role, role })),
    };
    if (action.kind === "dispatch") return {
        member: required("member", "负责人"), subject: required("subject", "标题"), brief: required("brief", "任务书"), upstreamSummary: optional("upstreamSummary"),
    };
    if (action.kind === "cancel") return { taskId: action.task.id, reason: optional("reason") };
    if (action.kind === "hire") return { name: required("name", "成员名"), role: required("role", "角色"), ...modelFields };
    if (action.kind === "fire") return { name: action.member, reason: optional("reason") };
    if (action.kind === "ask") return { member: action.member, message: required("message", "消息") };
    return modelFields;
}

function PanelActionDialog({ action, row, captainSessionId, roster, modelDirectories, close, onComplete }) {
    const config = PANEL_ACTIONS[action.kind];
    const withModel = action.kind === "hire" || action.kind === "model";
    const library = usePanelRoles(action.kind === "create" || action.kind === "hire");
    const catalog = useModelCatalog(withModel ? modelDirectories : undefined, row?.captainSessionId);
    const [modelFields, setModelFields] = React.useState(EMPTY_MODEL_FIELDS);
    const [busy, setBusy] = React.useState(false);
    const [error, setError] = React.useState(null);
    const lock = React.useRef(false);
    const submit = async (event) => {
        event.preventDefault();
        if (lock.current) return;
        lock.current = true;
        setBusy(true);
        setError(null);
        try {
            if (action.kind === "fire" && !canRetireMember(row, roster.find((member) => member.name === action.member))) {
                throw new Error("该成员已不在册，无法退休。");
            }
            const fields = collectPanelAction(action, new FormData(event.currentTarget), modelFields, captainSessionId);
            const result = action.kind === "create" ? await panelPost(config.path, fields) : await teamPost(row, config.path, fields);
            onComplete(action.kind, result);
        }
        catch (error) {
            setError(panelErrorText(error));
        }
        finally {
            lock.current = false;
            setBusy(false);
        }
    };
    return h(PanelOverlay, { title: config.title, busy, close },
        h("form", { className: "dtc-panel-form", onSubmit: submit },
            h(PanelActionFields, { action, roster, busy, library }),
            withModel ? h(ModelPicker, { catalog, ...modelFields, disabled: busy, onChange: setModelFields }) : null,
            error ? h("div", { className: "dtc-notice", "data-tone": "error", role: "alert" }, error) : null,
            h("div", { className: "dtc-modal-actions" }, h("button", {
                className: action.kind === "fire" ? "dtc-fire-confirm" : undefined,
                type: "submit", disabled: busy || (action.kind === "hire" && !library.roles?.length),
            }, busy ? "提交中…" : config.submit))));
}

function TeamDeleteDialog({ row, close, onComplete }) {
    const [force, setForce] = React.useState(false);
    const [busy, setBusy] = React.useState(false);
    const [error, setError] = React.useState(null);
    const lock = React.useRef(false);
    const removeTeam = async () => {
        if (lock.current) return;
        lock.current = true;
        setBusy(true);
        setError(null);
        try {
            const result = await teamPost(row, "/team/delete", { force });
            onComplete(result);
        }
        catch (failure) {
            // 只有服务端明确返回 team-busy 时才提示第二次确认，绝不自动重发。
            if (!force && isTeamDeletionBlocked(failure)) setForce(true);
            else setError(`删除失败：${panelErrorText(failure)}`);
        }
        finally {
            lock.current = false;
            setBusy(false);
        }
    };
    const taskCount = row.tasks?.length ?? 0;
    // 二次确认重新把焦点放在「关闭」，不继承第一次确认按钮的焦点。
    return h(PanelOverlay, { key: force ? "force" : "confirm", title: force ? "确认强制删除群聊" : "确认删除群聊", close, busy },
        h("div", { className: "dtc-panel-form dtc-delete-details" },
            h("p", null, h("strong", null, `「${row.name}」`), ` · 共 ${taskCount} 个任务`),
            h("p", { className: "dtc-muted" }, `工作区：${row.workspace}`),
            h("p", { className: "dtc-notice", "data-tone": "warning" }, "删除会永久移除本群聊的任务和聊天记录，无法恢复。"),
            force ? h("p", { className: "dtc-notice", "data-tone": "warning", role: "alert" },
                "仍有未完成的任务或忙碌成员。强制删除可能中断正在运行的成员子会话；确定要继续吗？") : null,
            error ? h("p", { className: "dtc-notice", "data-tone": "error", role: "alert" }, error) : null,
            h("div", { className: "dtc-modal-actions" },
                h("button", { type: "button", className: "dtc-plain", disabled: busy, onClick: close }, "取消"),
                h("button", { type: "button", className: "dtc-delete-confirm", disabled: busy, onClick: removeTeam },
                    busy ? "删除中…" : force ? "强制删除" : "确认删除"))));
}

// 按内容或差异读取选中文件，以只读文本、行号和语义色展示。
function diffLineTone(line) {
    if (/^(?:diff |index |@@|--- |\+\+\+ )/u.test(line)) return "meta";
    if (line.startsWith("+")) return "add";
    if (line.startsWith("-")) return "delete";
    return undefined;
}

function PreviewLines({ text, diff }) {
    const lines = React.useMemo(() => text.replace(/\r\n/gu, "\n").replace(/\n$/u, "").split("\n"), [text]);
    // 文件大小字节已由服务端限制，极短行的文件仍需限制首批 DOM 节点。
    const [limit, setLimit] = React.useState(500);
    return h(React.Fragment, null,
        h("div", { className: "dtc-preview-lines", tabIndex: 0, "aria-label": diff ? "差异行" : "文件内容" },
            lines.slice(0, limit).map((line, index) => h("div", { className: "dtc-preview-line", key: index, "data-diff": diff ? diffLineTone(line) : undefined },
                h("span", { "aria-hidden": true, className: "dtc-line-number" }, index + 1), h("code", null, line || " ")))),
        limit < lines.length ? h("button", { type: "button", onClick: () => setLimit(limit + 500) }, `显示更多行（${limit}/${lines.length}）`) : null);
}

function PreviewResult({ data, mode }) {
    if (data.binary === true || (mode === "diff" && /^(?:Binary files |GIT binary patch)/mu.test(data.diff ?? ""))) {
        return h("p", { className: "dtc-muted" }, `这是二进制文件，无法显示文本${typeof data.size === "number" ? `（${data.size} 字节）` : ""}。`);
    }
    const diff = mode === "diff";
    const text = (diff ? data.diff : data.content) ?? "";
    return h(React.Fragment, null,
        data.truncated ? h("div", { className: "dtc-notice", "data-tone": "warning" }, data.note || "文件太大，预览内容已截断。") : null,
        !data.truncated && data.note ? h("p", { className: "dtc-muted" }, data.note) : null,
        text ? h(PreviewLines, { text, diff }) : !data.note ? h("p", { className: "dtc-muted" }, diff ? "没有可显示的 Diff。" : "这是空文件。") : null);
}

function FilePreviewDrawer({ workspace, path, close }) {
    const [mode, setMode] = React.useState("content");
    const [attempt, retry] = React.useReducer((count) => count + 1, 0);
    const [result, setResult] = React.useState(null);
    const active = result?.mode === mode && result?.attempt === attempt ? result : null;
    React.useEffect(() => {
        const request = new AbortController();
        loadFilePreview(workspace, path, mode, request.signal).then((data) => {
            if (!request.signal.aborted) setResult({ mode, attempt, data });
        }, (error) => {
            if (!request.signal.aborted) setResult({ mode, attempt, error });
        });
        return () => request.abort();
    }, [workspace, path, mode, attempt]);
    return h(PanelOverlay, { title: "文件预览", close, drawer: true },
        h("div", { className: "dtc-drawer-path", title: path }, path),
        h("div", { className: "dtc-detail-row", role: "group", "aria-label": "预览方式" },
            h("button", { type: "button", "aria-pressed": mode === "content", onClick: () => setMode("content") }, "文件内容"),
            h("button", { type: "button", "aria-pressed": mode === "diff", onClick: () => setMode("diff") }, "Diff")),
        active === null ? h("p", { role: "status", className: "dtc-muted" }, "正在读取文件…") : null,
        active?.error ? h("div", { className: "dtc-drawer-error" },
            h("p", { role: "alert", className: "dtc-notice", "data-tone": "error" },
                active.error.status === 403 ? `禁止预览：${panelErrorText(active.error)}` : `预览失败：${panelErrorText(active.error)}`),
            active.error.status !== 403 ? h("button", { type: "button", onClick: retry }, "重试") : null) : null,
        active?.data ? h(PreviewResult, { key: `${mode}:${attempt}`, data: active.data, mode }) : null);
}

// 在汇报卡内确认通过或填写返工意见；结果由当前团队统一反馈。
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

// 渲染聚簇消息头、可高亮气泡、结构化汇报和历史原文。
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

// 在聊天流上方呈现当前待审卡；多张用静态透视叠层，详情按需展开。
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

// 组织筛选后的消息组、待审定位与群聊尾部滚动。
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

// 负责四视图导航、键盘切换和本地记忆，不发请求。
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

// 以本地时间显示今日事件，管理播放、暂停、拖动与清理。
const STUDIO_STEP_MS = 950;
const studioTime = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });

function useStudioReplay(events) {
    const [replay, setReplay] = React.useState(LIVE_STUDIO_REPLAY);
    const latest = React.useRef(events);
    React.useLayoutEffect(() => { latest.current = events; }, [events]);
    React.useEffect(() => {
        if (!replay.playing) return;
        const timer = window.setInterval(() => setReplay((current) => stepStudioReplay(current, latest.current)), STUDIO_STEP_MS);
        return () => window.clearInterval(timer);
    }, [replay.playing]);
    const index = events.findIndex((event) => event.key === replay.key);
    return {
        index, playing: replay.playing,
        toggle: () => setReplay((current) => toggleStudioReplay(current, events)),
        seek: (position) => setReplay({ key: events[position]?.key ?? null, playing: false }),
        goLive: () => setReplay(LIVE_STUDIO_REPLAY),
    };
}

function StudioTimeline({ events, replay, chat }) {
    const { index, playing, toggle, seek, goLive } = replay;
    const last = events.length - 1;
    const current = index < 0 ? last : index;
    const firstVisible = Math.max(0, Math.min(current - 2, last - 4));
    const list = events.slice(firstVisible, firstVisible + 5);
    return h("section", { className: "dtc-view-block dtc-studio-timeline", "aria-label": "今日时间轴回放" },
        h("header", { className: "dtc-view-heading" }, h("h3", null, "今日时间轴"),
            h("span", { className: "dtc-kind" }, "本地时间 · 逐事件回放")),
        h("p", { className: "dtc-view-caption" }, "按最近 200 条群聊消息和任务快照整理。回放高亮事件涉及的工位，不改写当前任务状态。"),
        chat.error ? h("p", { className: "dtc-view-empty", role: "status" }, `群聊暂未更新：${chat.error}`) : null,
        last < 0 ? h("p", { className: "dtc-view-empty" }, chat.loaded ? "今天暂无可回放事件。" : "正在读取群聊事件…") :
            h("div", { className: "dtc-timeline-controls" },
                h("div", { className: "dtc-timeline-top" },
                    h("button", { type: "button", onClick: toggle }, playing ? "暂停" : "播放"),
                    h("button", { type: "button", onClick: goLive, disabled: index < 0 && !playing }, "回到实时"),
                    h("span", { className: "dtc-view-caption" }, index < 0 ? `实时 · ${events.length} 项` : `回放 ${index + 1}/${events.length}`)),
                h("input", { type: "range", min: 0, max: last, step: 1, value: current, disabled: last === 0,
                    "aria-label": "拖动到事件", "aria-valuetext": `${current + 1}/${events.length} · ${studioTime.format(events[current].ts)}`,
                    onChange: (event) => seek(Number(event.target.value)) }),
                h("div", { className: "dtc-timeline-limits" },
                    h("time", null, studioTime.format(events[0].ts)), h("time", null, studioTime.format(events[last].ts))),
                h("ol", { className: "dtc-timeline-events", start: firstVisible + 1 }, list.map((event, offset) => {
                    const position = firstVisible + offset;
                    return h("li", { key: event.key }, h("button", {
                        type: "button", onClick: () => seek(position), "aria-current": position === index ? "step" : undefined,
                    }, h("time", { dateTime: new Date(event.ts).toISOString() }, studioTime.format(event.ts)),
                    h("span", { className: "dtc-kind" }, event.label),
                    h("strong", null, event.actor), h("span", { className: "dtc-timeline-text" }, event.text)));
                }))));
}

// 渲染研发办公室的矢量平面、成员工位、飞线和今日回放。
function StudioDesk({ desk, floor, highlighted, captainOnline }) {
    const captain = desk.id === STUDIO_CAPTAIN_ID;
    const state = captain && captainOnline === true ? "在线" : captain && captainOnline === undefined ? "状态未知" : STUDIO_STATES[desk.state];
    return h("li", {
        className: "dtc-studio-desk", "data-state": desk.state, "data-captain": captain || undefined,
        "data-highlight": highlighted || undefined, "aria-current": highlighted ? "true" : undefined,
        style: { left: `${desk.x / floor.width * 100}%`, top: `${desk.y / floor.height * 100}%` },
        title: [desk.name, desk.roleTitle || desk.role, state].filter(Boolean).join(" · "),
    }, h(RoleAvatar, { role: desk.role, activity: desk.state, size: "small" }),
    h("strong", { className: "dtc-desk-name" }, desk.name),
    h("span", { className: "dtc-desk-status" }, h("i", { className: "dtc-desk-signal", "aria-hidden": true }), state));
}

function StudioFloorplan({ floor, highlighted, captainOnline }) {
    const [captain, ...members] = floor.desks;
    const links = members.filter(({ state }) => state === "active" || state === "reported");
    return h("div", { className: "dtc-studio-floor", style: { height: floor.height } },
        h("svg", { className: "dtc-studio-wiring", viewBox: `0 0 ${floor.width} ${floor.height}`, preserveAspectRatio: "none", "aria-hidden": true },
            links.map((desk) => {
                const middle = (captain.y + desk.y) / 2;
                const d = `M ${captain.x} ${captain.y} C ${captain.x} ${middle}, ${desk.x} ${middle}, ${desk.x} ${desk.y}`;
                return h("g", { key: desk.id, "data-state": desk.state, "data-highlight": highlighted.has(desk.id) || undefined },
                    h("path", { d, className: "dtc-studio-wire-base", vectorEffect: "non-scaling-stroke" }),
                    h("path", { d, className: "dtc-studio-wire-beam", vectorEffect: "non-scaling-stroke" }));
            })),
        h("ul", { className: "dtc-studio-desks", "aria-label": "团队工位" }, floor.desks.map((desk) => h(StudioDesk, {
            key: desk.id, desk, floor, highlighted: highlighted.has(desk.id), captainOnline,
        }))));
}

function LiveStudio({ team, members, tasks, activities, chat }) {
    const nodes = React.useMemo(() => studioNodes(members, activities, team.captainOnline), [members, activities, team.captainOnline]);
    const floor = React.useMemo(() => studioFloor(nodes), [nodes]);
    const today = new Date().toDateString();
    const events = React.useMemo(() => buildStudioEvents(tasks, chat.messages, Date.now()), [tasks, chat.messages, today]);
    const replay = useStudioReplay(events);
    const highlighted = new Set(events[replay.index]?.actors ?? []);
    const archived = Boolean(team.dissolvedAt);
    return h("div", { className: "dtc-view-content dtc-live-studio", "data-still": archived || undefined },
        h("section", { className: "dtc-view-block" },
            h("header", { className: "dtc-view-heading" }, h("h3", null, "实时研发办公室"),
                h("span", { className: "dtc-kind" }, archived ? "归档快照" : "Live Studio")),
            h("p", { className: "dtc-view-caption" }, "飞线连接当下作业或待验收的工位；每张工位卡以团队任务状态为准。"),
            h(StudioFloorplan, { floor, highlighted, captainOnline: team.captainOnline }),
            nodes.length === 1 ? h("p", { className: "dtc-view-empty" }, "还没有成员工位。") : null),
        h(StudioTimeline, { events, replay, chat }));
}

// 显示 SVG 接力图，支持沿箭头查看任务、按成员聚焦及键盘选中。
const RELAY_LABELS = new Map(RELAY_TYPES);

function relayToggleProps(label, selected, dim, choose) {
    return {
        role: "button", tabIndex: 0, "aria-label": label, "aria-pressed": selected,
        "data-picked": selected || undefined, "data-dim": dim || undefined, onClick: choose,
        onKeyDown: (event) => {
            if (!["Enter", " "].includes(event.key)) return;
            event.preventDefault();
            if (!event.repeat) choose();
        },
    };
}

function RelayNode({ node, selected, dim, choose }) {
    const caption = [...node.name];
    const name = caption.length > 10 ? `${caption.slice(0, 9).join("")}…` : node.name;
    return h("g", { className: "dtc-relay-node", "data-captain": node.id === STUDIO_CAPTAIN_ID || undefined,
        "data-state": node.state, transform: `translate(${node.x} ${node.y})`, ...relayToggleProps(node.name, selected, dim, choose) },
    h("title", null, [node.name, node.roleTitle].filter(Boolean).join(" · ")),
    h("circle", { r: 18 }),
    h("path", { d: roleProfile(node.role).path, transform: "translate(-10 -10) scale(.83)", fill: "none", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" }),
    h("text", { x: 0, y: 33, textAnchor: "middle" }, name));
}

function RelayEdge({ edge, from, to, markerPrefix, selected, dim, choose }) {
    const geometry = relayGeometry(from, to);
    if (!geometry) return null;
    const label = `${RELAY_LABELS.get(edge.kind)}：${from.name} → ${to.name} · ${edge.taskIds.length} 项`;
    return h("g", { className: "dtc-relay-edge", "data-kind": edge.kind, ...relayToggleProps(label, selected, dim, choose) },
        h("title", null, label),
        h("path", { d: geometry.path, className: "dtc-relay-hit" }),
        h("path", { d: geometry.path, className: "dtc-relay-arrow", markerEnd: `url(#${markerPrefix}-${edge.kind})` }),
        h("text", { x: geometry.label[0], y: geometry.label[1], textAnchor: "middle", dominantBaseline: "central" }, String(edge.taskIds.length)));
}

function RelaySelection({ edge, node, points, edges, clear }) {
    if (!edge && !node) return null;
    const count = node ? edges.filter(({ from, to }) => from === node.id || to === node.id).length : null;
    return h("div", { className: "dtc-relay-selection" },
        h("div", { role: "status" }, edge ? h(React.Fragment, null,
            h("strong", null, `${RELAY_LABELS.get(edge.kind)} · ${points.get(edge.from).name} → ${points.get(edge.to).name}`),
            h("p", null, (edge.kind === "relay" ? edge.handoffs : edge.taskIds).join("、"))) :
            h(React.Fragment, null, h("strong", null, node.name), h("p", null, `${count} 条相关流向`))),
        h("button", { type: "button", onClick: clear }, "清除高亮"));
}

function RelayFlow({ nodes, tasks, messages }) {
    const [picked, setPicked] = React.useState(null);
    const markerPrefix = `dtc-relay-${React.useId().replace(/[^a-zA-Z0-9_-]/gu, "-")}`;
    const layout = React.useMemo(() => relayLayout(nodes), [nodes]);
    const points = React.useMemo(() => new Map(layout.points.map((node) => [node.id, node])), [layout]);
    const edges = React.useMemo(() => buildRelayEdges(nodes, tasks, messages), [nodes, tasks, messages]);
    const edge = picked?.type === "edge" ? edges.find(({ id }) => id === picked.id) : undefined;
    const node = picked?.type === "node" ? points.get(picked.id) : undefined;
    const choose = (type, id) => setPicked((current) => current?.type === type && current.id === id ? null : { type, id });
    const connected = (line) => edge ? line.id === edge.id : node ? [line.from, line.to].includes(node.id) : true;
    const highlighted = new Set(edges.filter(connected).flatMap(({ from, to }) => [from, to]));
    if (node) highlighted.add(node.id);
    return h("section", { className: "dtc-view-block", "aria-label": "接力流图" },
        h("header", { className: "dtc-view-heading" }, h("h3", null, "接力流图"), h("span", { className: "dtc-kind" }, "Relay Flow")),
        h("ul", { className: "dtc-relay-legend" }, RELAY_TYPES.map(([type, label]) => h("li", { key: type, "data-kind": type }, label))),
        h("p", { className: "dtc-view-caption" }, "箭头标明方向，数字按任务去重计数。派单含排队；接力按编号及验收顺序推断，不代表明确依赖。"),
        nodes.length <= 1 || edges.length === 0 ? h("p", { className: "dtc-view-empty" }, "暂无可绘制的任务交接。") : null,
        nodes.length > 1 ? h("div", { className: "dtc-relay-scroll" }, h("svg", {
            className: "dtc-relay-svg", viewBox: `0 0 ${layout.width} ${layout.height}`, role: "group", "aria-label": "成员与任务交接关系图",
        }, h("defs", null, RELAY_TYPES.map(([type]) => h("marker", {
            key: type, id: `${markerPrefix}-${type}`, className: "dtc-relay-marker", "data-kind": type,
            viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 5, markerHeight: 5, orient: "auto",
        }, h("path", { d: "M 0 0 L 10 5 L 0 10 Z" })))),
        edges.map((line) => h(RelayEdge, { key: line.id, edge: line, from: points.get(line.from), to: points.get(line.to), markerPrefix,
            selected: edge?.id === line.id, dim: !connected(line), choose: () => choose("edge", line.id) })),
        layout.points.map((point) => h(RelayNode, { key: point.id, node: point, selected: node?.id === point.id,
            dim: Boolean((edge || node) && !highlighted.has(point.id)), choose: () => choose("node", point.id) })))) : null,
        h(RelaySelection, { edge, node, points, edges, clear: () => setPicked(null) }));
}

// 展示四条任务泳道、只读任务详情和按任务推导的接力流图。
function BoardTaskCard({ task, now, dissolvedAt }) {
    const title = task.subject || "未命名任务";
    const duration = boardDuration(task, now, dissolvedAt);
    const fields = [["任务书", task.brief], ["汇报", task.summary], ["上游衔接", task.upstreamSummary], ["验收意见", task.reviewNote]].filter(([, value]) => value);
    return h("details", { className: "dtc-board-card", "data-status": task.status },
        h("summary", null, h("span", { className: "dtc-board-taskline" },
            h("span", { className: "dtc-board-taskid" }, task.id || "无编号"),
            h("span", { className: "dtc-board-taskstatus" }, BOARD_STATUS_LABELS[task.status])),
        h("strong", { className: "dtc-board-title" }, title),
        h("span", { className: "dtc-board-taskline dtc-view-caption" },
            h("span", null, task.assignee || "未指定负责人"), h("span", null, `${task.status === "queued" ? "等待" : "耗时"} ${duration ?? "—"}`))),
        fields.length ? h("dl", { className: "dtc-board-details" }, fields.map(([label, value]) => h("div", { key: label }, h("dt", null, label), h("dd", null, value)))) :
            h("p", { className: "dtc-view-empty" }, "没有补充详情。"));
}

function TaskBoard({ team, members, tasks, activities, messages }) {
    const { lanes, unclassified } = React.useMemo(() => groupBoardTasks(tasks), [tasks]);
    const nodes = React.useMemo(() => studioNodes(members, activities, team.captainOnline), [members, activities, team.captainOnline]);
    const now = Date.now();
    return h("div", { className: "dtc-view-content" },
        h("section", { className: "dtc-view-block dtc-board", "aria-label": "任务状态泳道" },
            h("header", { className: "dtc-view-heading" }, h("h3", null, "任务看板"), h("span", { className: "dtc-kind" }, `${tasks.length} 项任务`)),
            h("p", { className: "dtc-view-caption" }, "点击卡片查看详情。完成泳道含灰色撤单记录。"),
            unclassified > 0 ? h("p", { className: "dtc-view-caption" }, `${unclassified} 条任务未提供可识别状态，未计入泳道。`) : null,
            h("div", { className: "dtc-board-lanes" }, BOARD_LANES.map(([id, label]) => {
                const cards = lanes.get(id);
                return h("section", { key: id, className: "dtc-board-lane", "data-status": id, "aria-label": `${label}：${cards.length} 项` },
                    h("h4", null, label, h("span", { className: "dtc-kind" }, String(cards.length))),
                    cards.length > 0 ? h("ul", null, cards.map((task, index) => h("li", { key: task.id || index },
                        h(BoardTaskCard, { task, now, dissolvedAt: team.dissolvedAt })))) : h("p", { className: "dtc-view-empty" }, "暂无任务"));
            }))),
        h(RelayFlow, { nodes, tasks, messages }));
}

// 渲染战报概览、成员战绩、任务明细，并通过既有接口下载 Markdown。
const RECAP_PAGE_SIZE = 24;
const recapDateFormat = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function RecapTime({ value }) {
    const timestamp = chatTimestamp(value);
    const date = new Date(timestamp);
    return timestamp === null || Number.isNaN(date.getTime()) ? "—" : h("time", { dateTime: date.toISOString() }, recapDateFormat.format(date));
}

function downloadRecapMarkdown(anchor, report) {
    const url = URL.createObjectURL(new Blob([report.markdown], { type: "text/markdown;charset=utf-8" }));
    try {
        anchor.href = url;
        anchor.download = report.filename;
        anchor.click();
    }
    finally {
        anchor.removeAttribute("href");
        anchor.removeAttribute("download");
        // 让浏览器先开始读取下载，再释放对象 URL。
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
}

function RecapDownload({ team }) {
    const anchor = React.useRef(null);
    const request = React.useRef(null);
    const [result, setResult] = React.useState(null);
    React.useLayoutEffect(() => () => request.current?.abort(), []);
    const handleDownload = async () => {
        if (request.current) return;
        const controller = new AbortController();
        request.current = controller;
        setResult({ pending: true });
        try {
            const payload = await loadTeamReport(team.workspace, team.id, controller.signal);
            if (controller.signal.aborted || anchor.current === null) return;
            const report = readTeamReport(payload);
            downloadRecapMarkdown(anchor.current, report);
            setResult({ message: `已开始下载：${report.filename}` });
        }
        catch (error) {
            if (!controller.signal.aborted) setResult({ error: true, message: `导出失败：${panelErrorText(error)}` });
        }
        finally {
            if (request.current === controller) request.current = null;
        }
    };
    return h(React.Fragment, null,
        h("header", { className: "dtc-view-heading" }, h("h3", null, "战报复盘"),
            h("button", { type: "button", className: "dtc-recap-export", disabled: result?.pending === true || !team.id || !team.workspace, onClick: handleDownload },
                result?.pending ? "正在导出…" : "导出战报（Markdown）")),
        h("a", { ref: anchor, hidden: true }),
        result?.message ? h("p", { className: "dtc-recap-result dtc-notice", "data-tone": result.error ? "error" : "success", role: result.error ? "alert" : "status" }, result.message) : null);
}

function RecapOverview({ team, model }) {
    const kpis = [["成员（在队 / 历史）", `${model.activeMembers} / ${model.members.length}`], ["任务总数", model.tasks.length], ["累计返工", model.revisions]];
    return h("section", { className: "dtc-view-block", "aria-label": "团队概览" },
        h(RecapDownload, { team }),
        h("div", { className: "dtc-recap-identity" },
            h("strong", { className: "dtc-team-name" }, team.name || "未命名团队"),
            h("p", { className: "dtc-recap-copy" }, team.description || "暂无团队描述。"),
            h("p", { className: "dtc-view-caption" }, "建队时间（本地） · ", h(RecapTime, { value: team.createdAt }))),
        h("dl", { className: "dtc-recap-kpis" }, kpis.map(([label, value]) => h("div", { className: "dtc-kpi", key: label },
            h("dt", { className: "dtc-kpi-label" }, label), h("dd", { className: "dtc-kpi-value" }, value)))),
        h("div", { className: "dtc-recap-rate" },
            h("div", { className: "dtc-view-heading" }, h("span", null, "完成率"), h("strong", null, `${model.completion}%`)),
            h("progress", { value: model.completion, max: 100, "aria-label": "完成率" }),
            h("p", { className: "dtc-view-caption" }, "已验收通过数 ÷ 任务总数（含撤单）")),
        h("ul", { className: "dtc-recap-counts", "aria-label": "各状态任务计数" }, RECAP_STATUS_ORDER.map((status) => h("li", {
            className: "dtc-kind dtc-recap-status", key: status, "data-status": status,
        }, `${RECAP_STATUS_LABELS[status]} ${model.counts[status]}`)),
        model.unclassified > 0 ? h("li", { className: "dtc-kind" }, `未知状态 ${model.unclassified}`) : null));
}

function RecapMembers({ members }) {
    return h("section", { className: "dtc-view-block", "aria-label": "成员战绩" },
        h("header", { className: "dtc-view-heading" }, h("h3", null, "成员战绩"), h("span", { className: "dtc-kind" }, `共 ${members.length} 人`)),
        members.length === 0 ? h("p", { className: "dtc-view-empty" }, "暂无成员。") : h("ul", { className: "dtc-recap-list" },
            members.map(({ member, done, revisions, latest }) => h("li", {
                key: member.name, className: "dtc-recap-member", "data-removed": member.status === "removed" || undefined,
            }, h("div", { className: "dtc-recap-member-head" }, h(RoleAvatar, { role: member.role, size: "small" }),
                h("strong", null, member.name), member.roleTitle ? h("span", { className: "dtc-view-caption" }, member.roleTitle) : null,
                member.status === "removed" ? h("span", { className: "dtc-kind" }, "已移除") : null),
            h("div", { className: "dtc-recap-member-stats" }, h("span", null, `完成 ${done} 项`), h("span", null, `返工 ${revisions} 次`)),
            h("p", { className: "dtc-view-caption" }, "最近任务 · ", latest ? `${latest.id || "无编号"} · ${latest.subject || "未命名任务"}` : "暂无任务")))));
}

function RecapTask({ entry }) {
    const { task, fileCount, done } = entry;
    const conclusion = task.reviewNote || (done ? "验收通过（未填写备注）" : "暂无验收意见");
    return h("details", { className: "dtc-board-card dtc-recap-task", "data-status": task.status },
        h("summary", null,
            h("span", { className: "dtc-board-taskline" }, h("span", { className: "dtc-board-taskid" }, task.id || "无编号"),
                h("span", { className: "dtc-board-taskstatus" }, Object.hasOwn(RECAP_STATUS_LABELS, task.status) ? RECAP_STATUS_LABELS[task.status] : "未知状态")),
            h("strong", { className: "dtc-board-title" }, task.subject || "未命名任务"),
            h("span", { className: "dtc-board-taskline dtc-view-caption" }, h("span", null, `负责人 · ${task.assignee || "未指定"}`), h("span", null, `改动文件 ${fileCount}`))),
        h("dl", { className: "dtc-board-details" },
            done ? h("div", null, h("dt", null, "验收时间（本地）"), h("dd", null, h(RecapTime, { value: task.closedAt ?? task.reportedAt }))) : null,
            h("div", null, h("dt", null, "汇报摘要"), h("dd", null, task.summary || "暂无汇报摘要")),
            h("div", null, h("dt", null, "验收结论"), h("dd", null, conclusion))));
}

function RecapTasks({ tasks }) {
    const [limit, setLimit] = React.useState(RECAP_PAGE_SIZE);
    const visibleTasks = tasks.slice(0, limit);
    return h("section", { className: "dtc-view-block", "aria-label": "任务明细" },
        h("header", { className: "dtc-view-heading" }, h("h3", null, "任务明细"), h("span", { className: "dtc-kind" }, `共 ${tasks.length} 项`)),
        tasks.length === 0 ? h("p", { className: "dtc-view-empty" }, "暂无任务；有派单和验收记录后将在这里显示。") :
            h(React.Fragment, null,
                h("p", { className: "dtc-view-caption" }, "已完成任务按验收时间从早到晚排列，其余任务在后。展开卡片可看汇报和验收意见。"),
                h("ul", { className: "dtc-recap-list" }, visibleTasks.map((entry) => h("li", { key: entry.task.id ?? entry.index }, h(RecapTask, { entry }))))),
        limit < tasks.length ? h("button", { type: "button", onClick: () => setLimit((count) => count + RECAP_PAGE_SIZE) }, `显示更多任务（${limit}/${tasks.length}）`) : null);
}

function TeamRecap({ team }) {
    const { members, tasks } = team;
    const model = React.useMemo(() => buildTeamRecap({ members, tasks }), [members, tasks]);
    return h("div", { className: "dtc-view-content" }, h(RecapOverview, { team, model }), h(RecapMembers, { members: model.members }), h(RecapTasks, { tasks: model.tasks }));
}

// 组装群聊面板，管理会话跟随、单队操作、花名册和消息流。
function PanelRoster({ members, tasks, activities, detail, toggle }) {
    return h("div", { className: "dtc-roster", "aria-label": "团队花名册" }, members.map((member) => {
        const selected = detail?.name === member.name;
        const activity = activities.get(member.name) ?? "idle";
        const legacyState = memberWorkState(member, tasks);
        const status = activity === "idle" && legacyState === "done" ? "done" : MEMBER_ACTIVITY_LABELS[activity];
        const fork = member.source === "fork" ? ` · fork 自 ${shortId(member.forkedFrom)}` : "";
        const error = member.lastError !== undefined ? ` · ${member.lastError}` : "";
        return h("button", {
            key: member.name, type: "button", className: "dtc-chip", "aria-expanded": selected,
            title: `${member.roleTitle ?? member.role} · ${status}${fork}${error}`,
            onClick: () => toggle(selected ? null : member.name),
        }, h(RoleAvatar, { role: member.role, activity, size: "small" }),
        h("span", { className: "dtc-chip-name" }, member.name),
        h(SessionBadge, { source: member.source }),
        member.source === "fork" ? h("span", { className: "dtc-fork-tag" }, "fork") : null,
        h("span", { className: "dtc-model" }, member.model ?? "默认模型"));
    }));
}

function PanelNotice({ notice, dismiss }) {
    if (!notice?.text) return null;
    return h("div", { className: "dtc-notice dtc-panel-notice", role: notice.error ? "alert" : "status", "data-tone": notice.error ? "error" : notice.warning ? "warning" : "success" },
        h("span", null, notice.text), h("button", { type: "button", onClick: dismiss, "aria-label": "关闭操作提示" }, "×"));
}

function AwaySummary({ summary }) {
    if (!summary) return null;
    return h("details", { className: "dtc-away" },
        h("summary", null, `你离开期间：${summary.reports} 条新汇报 / ${summary.pending} 个待审`),
        h("p", null, "新汇报按最近 200 条群聊消息统计。待审任务可在下方验收卡处理。"));
}

function TeamOverlay({ overlay, row, roster, modelDirectories, close, complete }) {
    if (!overlay) return null;
    if (overlay.kind === "pull") return h(PullModal, { row, close, Overlay: PanelOverlay, onDone: (result) => { close(); void complete("pull", result); } });
    if (overlay.kind === "preview") return h(FilePreviewDrawer, { key: overlay.path, workspace: row.workspace, path: overlay.path, close });
    return h(PanelActionDialog, { key: overlay.kind, action: overlay, row, roster, modelDirectories, close,
        onComplete: (kind, result) => { close(); void complete(kind, result); } });
}

function TeamChatBody({ row, teamKey, rootRef, openResource, modelDirectories, refreshState, celebrate, topLevelOverlayOpen }) {
    const [view, setView] = React.useState(initialTeamView);
    const viewPrefix = `dtc-view-${React.useId()}`;
    const [draftText, setDraftText] = React.useState("");
    const [sending, setSending] = React.useState(false);
    const [sendError, setSendError] = React.useState(null);
    const [detailMember, setDetailMember] = React.useState(null);
    const [overlay, setOverlay] = React.useState(null);
    const [collapsed, setCollapsed] = React.useState(() => readPanelPreference(DTC_COMMAND_KEY) === "1");
    const [filter, setFilter] = React.useState(EMPTY_CHAT_FILTER);
    const [jump, setJump] = React.useState(null);
    // 轮询留在四视图容器；切换视图时只卸载各自的内容与交互。
    const [chat, refreshChat] = useChatTail(row.workspace, row.id);
    useReviewCelebration(chat, celebrate);
    const actions = useTeamInteractions(row, refreshState, refreshChat);
    const members = React.useMemo(() => (Array.isArray(row.members) ? row.members : [])
        .filter((member) => typeof member?.name === "string" && member.name !== ""), [row.members]);
    const tasks = React.useMemo(() => (Array.isArray(row.tasks) ? row.tasks : [])
        .filter((task) => task && typeof task === "object" && !Array.isArray(task)), [row.tasks]);
    const roster = React.useMemo(() => members.filter((member) => member.status !== "removed"), [members]);
    const memberMap = React.useMemo(() => new Map(members.map((member) => [member.name, member])), [members]);
    const taskMap = React.useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);
    const metrics = React.useMemo(() => teamChatMetrics(roster, tasks), [roster, tasks]);
    const taskIds = React.useMemo(() => [...new Set([...taskMap.keys(), ...chat.messages.map(recordTaskId)].filter(Boolean))], [taskMap, chat.messages]);
    const summary = useAwaySummary(teamKey, rootRef, chat, metrics.pending.length);
    const readOnly = Boolean(row.dissolvedAt);
    const overlayOpen = overlay !== null && (!readOnly || overlay.kind === "preview");
    const openDialog = (kind, fields = {}) => {
        if (!readOnly || kind === "preview") setOverlay({ kind, ...fields });
    };
    const closeDialog = () => setOverlay(null);
    const chooseView = (id) => {
        if (id === view) return;
        closeDialog();
        setView(id);
        saveTeamView(id);
    };
    const onCancel = readOnly ? undefined : (task) => openDialog("cancel", { task });
    const onRemind = readOnly ? undefined : (task) => openDialog("ask", {
        member: task.assignee, message: `请更新任务 ${task.id}「${task.subject}」的进度。如有卡点，说一下需要什么支持。`,
    });
    const reportActions = { onPreview: (path) => openDialog("preview", { path }), onReview: readOnly ? undefined : actions.review, isReviewBusy: actions.isReviewBusy };
    const toggleCommand = () => {
        setCollapsed(!collapsed);
        writePanelPreference(DTC_COMMAND_KEY, collapsed ? "0" : "1");
    };
    const jumpToReview = (taskId) => {
        setFilter(EMPTY_CHAT_FILTER);
        setJump({ taskId });
    };
    const send = async () => {
        if (readOnly || !draftText.trim() || sending) return;
        setSending(true);
        setSendError(null);
        setJump(null);
        try {
            const body = await fetchJson(SEND_URL, {
                method: "POST", headers: { "content-type": "application/json" },
                body: JSON.stringify({ workspace: row.workspace, team: row.id, text: draftText }),
            });
            setDraftText("");
            void refreshChat();
            if (body.delivered !== true) setSendError(body.note ?? "队长会话不在线，消息已记入群聊流。");
        }
        catch (error) {
            setSendError(panelErrorText(error));
        }
        finally {
            setSending(false);
        }
    };
    const showDetail = roster.find((member) => member.name === detailMember);
    const chatView = view === "chat" ? h(React.Fragment, null,
        !readOnly ? h("div", { className: "dtc-team-actions", "aria-label": "团队操作" },
            h("button", { type: "button", onClick: () => openDialog("dispatch"), disabled: roster.length === 0, title: roster.length === 0 ? "请先添加成员" : undefined }, "＋ 新任务"),
            h("button", { type: "button", onClick: () => openDialog("hire") }, "造人"),
            h("button", { type: "button", onClick: () => openDialog("model"), disabled: roster.length === 0 }, "全队对齐模型"),
            h("button", { type: "button", onClick: () => openDialog("pull") }, "＋ 拉入会话")) : null,
        h(CommandDeck, { team: row, metrics, collapsed, onToggle: toggleCommand }),
        h(AwaySummary, { summary }),
        h(PendingReviewStack, { pending: metrics.pending, onJump: jumpToReview, reportActions, overlayOpen: topLevelOverlayOpen || overlayOpen }),
        h(PanelRoster, { members: roster, tasks, activities: metrics.activities, detail: showDetail, toggle: setDetailMember }),
        showDetail ? h(MemberDetail, {
            key: showDetail.name, row, member: showDetail, activity: metrics.activities.get(showDetail.name) ?? "idle",
            modelDirectories, openResource: (parentId, childId) => openResource?.(parentId, childId),
            onSaved: () => { setDetailMember(null); void actions.complete("saved", {}); }, close: () => setDetailMember(null),
            onHire: readOnly ? undefined : () => openDialog("hire", { role: showDetail.role }),
            onAsk: readOnly ? undefined : () => openDialog("ask", { member: showDetail.name }), onCancel,
            onFire: () => openDialog("fire", { member: showDetail.name }),
        }) : null,
        h(ChatFilters, {
            filter, setFilter: (next) => { setJump(null); setFilter(next); },
            members, activities: metrics.activities, taskIds, messages: chat.messages,
        }),
        h(ChatStream, { chat, filter, taskMap, memberMap, activities: metrics.activities,
            workTasks: tasks.filter((task) => task.status === "active" || task.status === "queued"), jump, reportActions, onCancel, onRemind }),
        sendError !== null ? h("div", { className: "dtc-banner", role: "alert" }, sendError) : null,
        !readOnly ? h(ChatComposer, { draft: draftText, setDraft: setDraftText, sending, onSend: send, members: roster, activities: metrics.activities, teamKey }) : null,
        overlayOpen ? h(TeamOverlay, { overlay, row, roster, modelDirectories, close: closeDialog, complete: actions.complete }) : null) : null;
    const viewContents = {
        chat: chatView,
        studio: h(LiveStudio, { team: row, members, tasks, activities: metrics.activities, chat }),
        board: h(TaskBoard, { team: row, members, tasks, activities: metrics.activities, messages: chat.messages }),
        recap: h(TeamRecap, { team: row }),
    };
    return h(React.Fragment, null,
        h(TeamViewTabs, { prefix: viewPrefix, view, onChange: chooseView }),
        readOnly ? h("p", { className: "dtc-muted dtc-archived-note" }, "该群聊已解散，仅供回看。") : null,
        h(PanelNotice, { notice: actions.notice, dismiss: actions.dismissNotice }),
        h(TeamViewPanel, { prefix: viewPrefix, view }, viewContents[view]));
}

function TeamChatPanel({ openResource, modelDirectories, sidebarRight, selectionMemory }) {
    const [state, refreshState] = useTeamState();
    const sessionId = useMountedSession(sidebarRight);
    const celebration = useCelebration();
    const confirmCreation = useCreationCelebration(state, sessionId, celebration.celebrate);
    const [selection, setSelection] = React.useState(() => selectionMemory?.current ?? INITIAL_TEAM_SELECTION);
    const [theme, setTheme] = React.useState(initialPanelTheme);
    const [createFor, setCreateFor] = React.useState(null);
    const [deleteTarget, setDeleteTarget] = React.useState(null);
    const [removedRows, setRemovedRows] = React.useState(() => new Set());
    const [notice, setNotice] = React.useState(null);
    const rootRef = React.useRef(null);
    const latestSession = React.useRef(sessionId);
    const rows = state.rows.filter((candidate) => !removedRows.has(teamRowIdentity(candidate)));
    const selected = state.loaded && (state.error === null || state.rows.length > 0) ? followPanelTeam(rows, sessionId, selection) : selection;
    const row = rows.find((candidate) => teamPanelKey(candidate) === selected.key);
    const rowIdentity = row ? teamRowIdentity(row) : null;
    const canConfirmDelete = row && deleteTarget?.identity === rowIdentity && deleteTarget.sessionId === sessionId;
    const canConfirmCreate = createFor !== null && createFor === sessionId;
    React.useLayoutEffect(() => {
        latestSession.current = sessionId;
        setCreateFor(null);
        setDeleteTarget(null);
    }, [sessionId]);
    React.useLayoutEffect(() => {
        if (!state.loaded) return;
        if (selectionMemory) selectionMemory.current = selected;
        if (selection !== selected) setSelection(selected);
    }, [state.loaded, selected, selection, selectionMemory]);
    const chooseTeam = (key) => {
        setDeleteTarget(null);
        setSelection({ sessionId, key, manual: true });
    };
    const changeTheme = (id) => {
        setTheme(id);
        writePanelPreference(DTC_THEME_KEY, id);
    };
    const onCreated = async (kind, result) => {
        if (latestSession.current === sessionId) {
            setCreateFor(null);
            setNotice(panelOutcome(kind, result));
            confirmCreation(result.team);
        }
        const snapshot = await refreshState();
        if (latestSession.current !== sessionId) return;
        const created = snapshot?.rows.find((candidate) => candidate.id === result.team?.id && candidate.captainSessionId === result.team?.captainSessionId);
        if (created) chooseTeam(teamPanelKey(created));
    };
    const onDeleted = (result) => {
        // 请求成功后即排除被删除的那一代团队，刷新失败也不会把旧记录留在选择器里。
        setRemovedRows((previous) => new Set([...previous, deleteTarget.identity]));
        setDeleteTarget((current) => current === deleteTarget ? null : current);
        setNotice(panelOutcome("delete", result));
        void refreshState();
    };
    return h("div", { className: "dtc-root", "data-dtc-theme": theme, ref: rootRef, onPointerDownCapture: celebration.unlock, onKeyDownCapture: celebration.unlock },
        h(CelebrationBurst, { burst: celebration.burst }),
        h("div", { className: "dtc-toolbar" },
            rows.length > 0 ? h("select", {
                className: "dtc-team-picker", "aria-label": "选择团队", value: row ? selected.key : "", onChange: (event) => chooseTeam(event.target.value),
            }, h("option", { value: "", disabled: true }, "选择群聊"), rows.map((candidate) => h("option", {
                key: teamPanelKey(candidate), value: teamPanelKey(candidate),
            }, `${candidate.name}（${candidate.workspace.length > 28 ? candidate.workspace.slice(-28) : candidate.workspace}）`))) : null,
            row ? h("button", { type: "button", title: `删除群聊「${row.name}」`, onClick: () => setDeleteTarget({ identity: rowIdentity, sessionId }) }, "删除群聊") : null,
            h(ThemePicker, { theme, onChange: changeTheme }),
            h(CelebrationToggle, { enabled: celebration.enabled, reduced: celebration.reduced, toggle: celebration.toggle }),
            h("button", { type: "button", onClick: refreshState }, "刷新"),
            h("button", { type: "button", disabled: sessionId === null, title: sessionId === null ? "请先打开要担任队长的会话" : undefined, onClick: () => setCreateFor(sessionId) }, "＋ 新建群聊")),
        state.error !== null ? h("div", { className: "dtc-banner", role: "alert" }, state.error) : null,
        h(PanelNotice, { notice, dismiss: () => setNotice(null) }),
        row ? h(TeamChatBody, { key: selected.key, row, teamKey: selected.key, rootRef, openResource, modelDirectories, refreshState,
            celebrate: celebration.celebrate, topLevelOverlayOpen: Boolean(canConfirmDelete || canConfirmCreate) }) :
            h("div", { className: "dtc-empty" }, !state.loaded ? "正在读取团队状态…" : rows.length > 0
                ? "当前会话没有群聊。可从上方选择团队，或新建群聊。" : "还没有群聊团队。点击「新建群聊」，当前会话将担任队长。"),
        canConfirmDelete ? h(TeamDeleteDialog, { key: rowIdentity, row, close: () => setDeleteTarget(null), onComplete: onDeleted }) : null,
        canConfirmCreate ? h(PanelActionDialog, {
            action: { kind: "create" }, captainSessionId: sessionId, close: () => setCreateFor(null), onComplete: onCreated,
        }) : null);
}

// 注册两种宿主页签、触发自动切页并导出客户端插件入口。
function apply(ctx) {
    installStyles();
    // 双挂载策略：
    // - 装了 dsh-better-sidebar（ctx.betterSidebar 服务在）→ 走它的 registerTab：
    //   它接管了「开始」页与指南槽，外来原生类型在那边没有入口，只有服务描述符才会出卡片。
    // - 没装 → 走宿主原生 sidebarRightTabs.register + guide 入口。
    // 两条路径互斥（避免 kind 撞车），先后就绪顺序不定，用标志位协调。
    var bs = { service: null };
    var nativeReg = { skip: false, dispose: null };
    // 宿主换页时可能重挂载面板，同一次激活共用已选群聊记录。
    const selectionMemory = { current: null };
    // —— 模式 A：better-sidebar 在场 ——
    ctx.inject(["betterSidebar", "sidebarRight", "modelDirectories"], (native) => {
        bs.service = native.betterSidebar;
        nativeReg.skip = true;
        if (nativeReg.dispose !== null) {
            nativeReg.dispose();
            nativeReg.dispose = null;
        }
        native.effect(() => native.betterSidebar.registerTab({
            id: TAB_KIND,
            title: () => "群聊",
            description: () => "多角色开发团队群聊：花名册、派单汇报气泡、成员详情与模型切换",
            order: 60,
            single: true,
            icon: (size) => h("span", { style: { fontSize: size, lineHeight: 1 } }, "💬"),
            component: (props) => h(TeamChatPanel, {
                openResource: (parentId, childId) => {
                    var sidebar = native.sidebarRight;
                    if (sidebar === undefined || typeof sidebar.openResource !== "function")
                        return;
                    try {
                        sidebar.openResource(`dsh-resource://subagentchat/session/${encodeURIComponent(childId)}?parent=${encodeURIComponent(parentId)}&mode=continuable`, { kind: "subagentchat", preferNewPane: true });
                    }
                    catch {
                        // 打开失败静默：用户可以从成员详情再试
                    }
                },
                modelDirectories: native.modelDirectories,
                sidebarRight: native.sidebarRight,
                selectionMemory,
            }),
        }));
    });
    // —— 模式 B：无 better-sidebar → 宿主原生注册（含指南入口）——
    ctx.inject(["sidebarRight", "sidebarRightTabs", "slots", "modelDirectories"], (native) => {
        if (nativeReg.skip)
            return;
        var disposeTabs = native.effect(() => native.sidebarRightTabs.register({
            id: TAB_ID,
            kind: TAB_KIND,
            title: () => "群聊",
            guide: [{ id: TAB_ID, order: 60, title: () => "群聊", description: () => "多角色开发团队群聊" }],
        }));
        native.slots.inject("sidebar.right.pane.tab", () => {
            var dispose = native.slots.register({
                name: "sidebar.right.pane.tab",
                key: TAB_ID,
                inject: () => ({
                    openResource: (parentId, childId) => {
                        var sidebar = native.sidebarRight;
                        if (sidebar === undefined || typeof sidebar.openResource !== "function")
                            return;
                        try {
                            sidebar.openResource(`dsh-resource://subagentchat/session/${encodeURIComponent(childId)}?parent=${encodeURIComponent(parentId)}&mode=continuable`, { kind: "subagentchat", preferNewPane: true });
                        }
                        catch {
                            // 打开失败静默：用户可以从成员详情再试
                        }
                    },
                    modelDirectories: native.modelDirectories,
                    sidebarRight: native.sidebarRight,
                    selectionMemory,
                }),
            }, TeamChatPanel);
            return () => {
                dispose();
            };
        });
        nativeReg.dispose = disposeTabs;
    });
    // —— 自动切页（两种模式共用）：有群的会话自动切到群聊页签，只在右栏收起时切
    // （不抢焦点），本次页面加载至多触发一次；队长会话匹配当前会话才触发。
    // 打开动作按运行时可用面选择：better-sidebar 服务在 → openTab({type})，否则原生 openTab(kind)。
    ctx.inject(["sidebarRight"], (native) => {
        native.effect(() => {
            var opened = false;
            var poll = () => {
                if (opened)
                    return;
                var sidebar = native.sidebarRight;
                if (sidebar === undefined || typeof sidebar.mounted?.getSnapshot !== "function")
                    return;
                var current = sidebar.mounted.getSnapshot();
                if (current === undefined || current === null)
                    return;
                fetchJson(STATE_URL).then((body) => {
                    if (opened)
                        return;
                    var mine = (body.teams ?? []).some((team) => team.captainSessionId === current)
                        || (body.otherWorkspaces ?? []).some((entry) => (entry.teams ?? []).some((team) => team.captainSessionId === current));
                    if (!mine)
                        return;
                    opened = true;
                    if (typeof sidebar.isExpanded === "function" && sidebar.isExpanded())
                        return;
                    try {
                        if (bs.service !== null)
                            bs.service.openTab({ type: TAB_KIND });
                        else
                            sidebar.openTab(TAB_KIND);
                    }
                    catch {
                        // 打开失败不影响手动使用
                    }
                }).catch(() => undefined);
            };
            var timer = window.setInterval(poll, 6000);
            return () => {
                opened = true;
                window.clearInterval(timer);
            };
        });
    });
}
exports.apply = apply;
exports.inject = ["slots", "modelDirectories"];

        return module.exports;
    },
});
// rev-bust 2026-12-30T12:17:57.883Z
