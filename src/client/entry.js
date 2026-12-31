// 注册两种宿主页签、触发自动切页并导出客户端插件入口。
import { h } from "./runtime.js";
import { TAB_ID, TAB_KIND, STATE_URL } from "./constants.js";
import { installStyles } from "./styles.js";
import { fetchJson } from "./api.js";
import { TeamChatPanel } from "./components/TeamChatPanel.js";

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

export { apply };
export const inject = ["slots", "modelDirectories"];
