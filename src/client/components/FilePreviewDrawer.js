// 按内容或差异读取选中文件，以只读文本、行号和语义色展示。
import { React, h } from "../runtime.js";
import { loadFilePreview, panelErrorText } from "../api.js";
import { PanelOverlay } from "./PanelOverlay.js";

function diffLineTone(line) {
    if (/^(?:diff |index |@@|--- |\+\+\+ )/u.test(line)) return "meta";
    if (line.startsWith("+")) return "add";
    if (line.startsWith("-")) return "delete";
    return undefined;
}

function PreviewLines({ text, diff }) {
    const lines = React.useMemo(() => text.replace(/\r\n/gu, "\n").replace(/\n$/u, "").split("\n"), [text]);
    // 文件大小字节已由服务端限制，极短行的文件仍需限制首批 DOM 节点。
    const [limit, setLimit] = React.useState(500);
    return h(React.Fragment, null,
        h("div", { className: "dtc-preview-lines", tabIndex: 0, "aria-label": diff ? "差异行" : "文件内容" },
            lines.slice(0, limit).map((line, index) => h("div", { className: "dtc-preview-line", key: index, "data-diff": diff ? diffLineTone(line) : undefined },
                h("span", { "aria-hidden": true, className: "dtc-line-number" }, index + 1), h("code", null, line || " ")))),
        limit < lines.length ? h("button", { type: "button", onClick: () => setLimit(limit + 500) }, `显示更多行（${limit}/${lines.length}）`) : null);
}

function PreviewResult({ data, mode }) {
    if (data.binary === true || (mode === "diff" && /^(?:Binary files |GIT binary patch)/mu.test(data.diff ?? ""))) {
        return h("p", { className: "dtc-muted" }, `这是二进制文件，无法显示文本${typeof data.size === "number" ? `（${data.size} 字节）` : ""}。`);
    }
    const diff = mode === "diff";
    const text = (diff ? data.diff : data.content) ?? "";
    return h(React.Fragment, null,
        data.truncated ? h("div", { className: "dtc-notice", "data-tone": "warning" }, data.note || "文件太大，预览内容已截断。") : null,
        !data.truncated && data.note ? h("p", { className: "dtc-muted" }, data.note) : null,
        text ? h(PreviewLines, { text, diff }) : !data.note ? h("p", { className: "dtc-muted" }, diff ? "没有可显示的 Diff。" : "这是空文件。") : null);
}

function FilePreviewDrawer({ workspace, path, close }) {
    const [mode, setMode] = React.useState("content");
    const [attempt, retry] = React.useReducer((count) => count + 1, 0);
    const [result, setResult] = React.useState(null);
    const active = result?.mode === mode && result?.attempt === attempt ? result : null;
    React.useEffect(() => {
        const request = new AbortController();
        loadFilePreview(workspace, path, mode, request.signal).then((data) => {
            if (!request.signal.aborted) setResult({ mode, attempt, data });
        }, (error) => {
            if (!request.signal.aborted) setResult({ mode, attempt, error });
        });
        return () => request.abort();
    }, [workspace, path, mode, attempt]);
    return h(PanelOverlay, { title: "文件预览", close, drawer: true },
        h("div", { className: "dtc-drawer-path", title: path }, path),
        h("div", { className: "dtc-detail-row", role: "group", "aria-label": "预览方式" },
            h("button", { type: "button", "aria-pressed": mode === "content", onClick: () => setMode("content") }, "文件内容"),
            h("button", { type: "button", "aria-pressed": mode === "diff", onClick: () => setMode("diff") }, "Diff")),
        active === null ? h("p", { role: "status", className: "dtc-muted" }, "正在读取文件…") : null,
        active?.error ? h("div", { className: "dtc-drawer-error" },
            h("p", { role: "alert", className: "dtc-notice", "data-tone": "error" },
                active.error.status === 403 ? `禁止预览：${panelErrorText(active.error)}` : `预览失败：${panelErrorText(active.error)}`),
            active.error.status !== 403 ? h("button", { type: "button", onClick: retry }, "重试") : null) : null,
        active?.data ? h(PreviewResult, { key: `${mode}:${attempt}`, data: active.data, mode }) : null);
}

export { FilePreviewDrawer };
