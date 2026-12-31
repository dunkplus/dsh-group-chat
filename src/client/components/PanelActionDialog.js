// 群聊闭环操作表单及不可逆的成员退休、删群确认。
import { React, h } from "../runtime.js";
import { ROLES_URL } from "../constants.js";
import { fetchJson, panelPost, teamPost, panelErrorText } from "../api.js";
import { roleProfile } from "../appearance.js";
import { useModelCatalog } from "../hooks.js";
import { canRetireMember, isTeamDeletionBlocked } from "../panelModel.js";
import { ModelPicker } from "./ModelPicker.js";
import { PanelOverlay } from "./PanelOverlay.js";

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

export { PanelActionDialog, TeamDeleteDialog };
