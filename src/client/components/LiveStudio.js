// 渲染研发办公室的矢量平面、成员工位、飞线和今日回放。
import { React, h } from "../runtime.js";
import { STUDIO_CAPTAIN_ID, STUDIO_STATES, studioNodes, studioFloor, buildStudioEvents } from "../studioModel.js";
import { RoleAvatar } from "./RoleAvatar.js";
import { StudioTimeline, useStudioReplay } from "./StudioTimeline.js";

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

export { LiveStudio };
