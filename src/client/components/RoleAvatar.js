// 渲染角色矢量头像、四态任务光环及本体成员徽章。
import { React, h } from "../runtime.js";
import { ROLE_PROFILES, roleProfile } from "../appearance.js";
import { MEMBER_ACTIVITY_LABELS } from "../chatModel.js";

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

export { RoleAvatar, SessionBadge };
