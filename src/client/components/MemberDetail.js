// 展示成员任务与会话入口，并处理模型配置的编辑与保存。
import { React, h } from "../runtime.js";
import { MODEL_URL } from "../constants.js";
import { fetchJson } from "../api.js";
import { shortId } from "../utils.js";
import { useModelCatalog } from "../hooks.js";
import { canRetireMember } from "../panelModel.js";
import { ModelPicker } from "./ModelPicker.js";
import { RoleAvatar, SessionBadge } from "./RoleAvatar.js";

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

export { MemberDetail };
