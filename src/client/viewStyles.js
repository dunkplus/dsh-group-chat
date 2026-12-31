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

export { VIEW_CSS };
