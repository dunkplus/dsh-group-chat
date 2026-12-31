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

export { DTC_THEMES, DTC_THEME_KEY, DTC_COMMAND_KEY, ROLE_PROFILES, roleProfile, readPanelPreference, writePanelPreference, initialPanelTheme };
