// 从宿主会话列表选择一个会话，以副本或本体加入当前群聊。
import { React, h } from "../runtime.js";
import { SESSIONS_URL } from "../constants.js";
import { fetchJson, panelErrorText, teamPost } from "../api.js";
import { availablePullSessions, pullSessionFields } from "../panelModel.js";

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

export { PullModal };
