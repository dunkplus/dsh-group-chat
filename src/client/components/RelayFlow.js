// 显示 SVG 接力图，支持沿箭头查看任务、按成员聚焦及键盘选中。
import { React, h } from "../runtime.js";
import { roleProfile } from "../appearance.js";
import { STUDIO_CAPTAIN_ID } from "../studioModel.js";
import { RELAY_TYPES, buildRelayEdges, relayLayout, relayGeometry } from "../relayModel.js";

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

export { RelayFlow };
