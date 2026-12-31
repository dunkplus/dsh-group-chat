// 定义四套主题令牌与群聊布局，负责向宿主页注入作用域内样式。
import { VIEW_CSS } from "./viewStyles.js";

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

export { installStyles };
