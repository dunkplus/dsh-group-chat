// 封装 JSON 请求及服务错误信息。
import { PANEL_BASE } from "./constants.js";

async function fetchJson(url, init) {
    var response = await fetch(url, init);
    var body = await response.json().catch(() => undefined);
    if (!response.ok) {
        const error = new Error(body?.error !== undefined ? String(body.error) : `HTTP ${response.status}`);
        error.status = response.status;
        error.code = body?.code;
        throw error;
    }
    if (body === undefined || body === null) throw new Error("服务未返回有效 JSON。");
    return body;
}

function panelPost(path, fields) {
    return fetchJson(`${PANEL_BASE}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(fields),
    });
}

function teamPost(row, path, fields) {
    return panelPost(path, { ...fields, workspace: row.workspace, team: row.id });
}

function loadFilePreview(workspace, path, mode, signal) {
    const query = new URLSearchParams({ workspace, path, mode });
    return fetchJson(`${PANEL_BASE}/file-preview?${query}`, { signal });
}

function loadTeamReport(workspace, team, signal) {
    const query = new URLSearchParams({ workspace, team });
    return fetchJson(`${PANEL_BASE}/export?${query}`, { method: "GET", signal });
}

function panelErrorText(error) {
    const message = error?.message ?? String(error);
    return error?.code ? `${message}（${error.code}）` : message;
}

export { fetchJson, panelPost, teamPost, loadFilePreview, loadTeamReport, panelErrorText };
