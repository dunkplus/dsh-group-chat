// 渲染战报概览、成员战绩、任务明细，并通过既有接口下载 Markdown。
import { React, h } from "../runtime.js";
import { loadTeamReport, panelErrorText } from "../api.js";
import { chatTimestamp } from "../chatModel.js";
import { RECAP_STATUS_ORDER, RECAP_STATUS_LABELS, buildTeamRecap, readTeamReport } from "../recapModel.js";
import { RoleAvatar } from "./RoleAvatar.js";

const RECAP_PAGE_SIZE = 24;
const recapDateFormat = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function RecapTime({ value }) {
    const timestamp = chatTimestamp(value);
    const date = new Date(timestamp);
    return timestamp === null || Number.isNaN(date.getTime()) ? "—" : h("time", { dateTime: date.toISOString() }, recapDateFormat.format(date));
}

function downloadRecapMarkdown(anchor, report) {
    const url = URL.createObjectURL(new Blob([report.markdown], { type: "text/markdown;charset=utf-8" }));
    try {
        anchor.href = url;
        anchor.download = report.filename;
        anchor.click();
    }
    finally {
        anchor.removeAttribute("href");
        anchor.removeAttribute("download");
        // 让浏览器先开始读取下载，再释放对象 URL。
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
}

function RecapDownload({ team }) {
    const anchor = React.useRef(null);
    const request = React.useRef(null);
    const [result, setResult] = React.useState(null);
    React.useLayoutEffect(() => () => request.current?.abort(), []);
    const handleDownload = async () => {
        if (request.current) return;
        const controller = new AbortController();
        request.current = controller;
        setResult({ pending: true });
        try {
            const payload = await loadTeamReport(team.workspace, team.id, controller.signal);
            if (controller.signal.aborted || anchor.current === null) return;
            const report = readTeamReport(payload);
            downloadRecapMarkdown(anchor.current, report);
            setResult({ message: `已开始下载：${report.filename}` });
        }
        catch (error) {
            if (!controller.signal.aborted) setResult({ error: true, message: `导出失败：${panelErrorText(error)}` });
        }
        finally {
            if (request.current === controller) request.current = null;
        }
    };
    return h(React.Fragment, null,
        h("header", { className: "dtc-view-heading" }, h("h3", null, "战报复盘"),
            h("button", { type: "button", className: "dtc-recap-export", disabled: result?.pending === true || !team.id || !team.workspace, onClick: handleDownload },
                result?.pending ? "正在导出…" : "导出战报（Markdown）")),
        h("a", { ref: anchor, hidden: true }),
        result?.message ? h("p", { className: "dtc-recap-result dtc-notice", "data-tone": result.error ? "error" : "success", role: result.error ? "alert" : "status" }, result.message) : null);
}

function RecapOverview({ team, model }) {
    const kpis = [["成员（在队 / 历史）", `${model.activeMembers} / ${model.members.length}`], ["任务总数", model.tasks.length], ["累计返工", model.revisions]];
    return h("section", { className: "dtc-view-block", "aria-label": "团队概览" },
        h(RecapDownload, { team }),
        h("div", { className: "dtc-recap-identity" },
            h("strong", { className: "dtc-team-name" }, team.name || "未命名团队"),
            h("p", { className: "dtc-recap-copy" }, team.description || "暂无团队描述。"),
            h("p", { className: "dtc-view-caption" }, "建队时间（本地） · ", h(RecapTime, { value: team.createdAt }))),
        h("dl", { className: "dtc-recap-kpis" }, kpis.map(([label, value]) => h("div", { className: "dtc-kpi", key: label },
            h("dt", { className: "dtc-kpi-label" }, label), h("dd", { className: "dtc-kpi-value" }, value)))),
        h("div", { className: "dtc-recap-rate" },
            h("div", { className: "dtc-view-heading" }, h("span", null, "完成率"), h("strong", null, `${model.completion}%`)),
            h("progress", { value: model.completion, max: 100, "aria-label": "完成率" }),
            h("p", { className: "dtc-view-caption" }, "已验收通过数 ÷ 任务总数（含撤单）")),
        h("ul", { className: "dtc-recap-counts", "aria-label": "各状态任务计数" }, RECAP_STATUS_ORDER.map((status) => h("li", {
            className: "dtc-kind dtc-recap-status", key: status, "data-status": status,
        }, `${RECAP_STATUS_LABELS[status]} ${model.counts[status]}`)),
        model.unclassified > 0 ? h("li", { className: "dtc-kind" }, `未知状态 ${model.unclassified}`) : null));
}

function RecapMembers({ members }) {
    return h("section", { className: "dtc-view-block", "aria-label": "成员战绩" },
        h("header", { className: "dtc-view-heading" }, h("h3", null, "成员战绩"), h("span", { className: "dtc-kind" }, `共 ${members.length} 人`)),
        members.length === 0 ? h("p", { className: "dtc-view-empty" }, "暂无成员。") : h("ul", { className: "dtc-recap-list" },
            members.map(({ member, done, revisions, latest }) => h("li", {
                key: member.name, className: "dtc-recap-member", "data-removed": member.status === "removed" || undefined,
            }, h("div", { className: "dtc-recap-member-head" }, h(RoleAvatar, { role: member.role, size: "small" }),
                h("strong", null, member.name), member.roleTitle ? h("span", { className: "dtc-view-caption" }, member.roleTitle) : null,
                member.status === "removed" ? h("span", { className: "dtc-kind" }, "已移除") : null),
            h("div", { className: "dtc-recap-member-stats" }, h("span", null, `完成 ${done} 项`), h("span", null, `返工 ${revisions} 次`)),
            h("p", { className: "dtc-view-caption" }, "最近任务 · ", latest ? `${latest.id || "无编号"} · ${latest.subject || "未命名任务"}` : "暂无任务")))));
}

function RecapTask({ entry }) {
    const { task, fileCount, done } = entry;
    const conclusion = task.reviewNote || (done ? "验收通过（未填写备注）" : "暂无验收意见");
    return h("details", { className: "dtc-board-card dtc-recap-task", "data-status": task.status },
        h("summary", null,
            h("span", { className: "dtc-board-taskline" }, h("span", { className: "dtc-board-taskid" }, task.id || "无编号"),
                h("span", { className: "dtc-board-taskstatus" }, Object.hasOwn(RECAP_STATUS_LABELS, task.status) ? RECAP_STATUS_LABELS[task.status] : "未知状态")),
            h("strong", { className: "dtc-board-title" }, task.subject || "未命名任务"),
            h("span", { className: "dtc-board-taskline dtc-view-caption" }, h("span", null, `负责人 · ${task.assignee || "未指定"}`), h("span", null, `改动文件 ${fileCount}`))),
        h("dl", { className: "dtc-board-details" },
            done ? h("div", null, h("dt", null, "验收时间（本地）"), h("dd", null, h(RecapTime, { value: task.closedAt ?? task.reportedAt }))) : null,
            h("div", null, h("dt", null, "汇报摘要"), h("dd", null, task.summary || "暂无汇报摘要")),
            h("div", null, h("dt", null, "验收结论"), h("dd", null, conclusion))));
}

function RecapTasks({ tasks }) {
    const [limit, setLimit] = React.useState(RECAP_PAGE_SIZE);
    const visibleTasks = tasks.slice(0, limit);
    return h("section", { className: "dtc-view-block", "aria-label": "任务明细" },
        h("header", { className: "dtc-view-heading" }, h("h3", null, "任务明细"), h("span", { className: "dtc-kind" }, `共 ${tasks.length} 项`)),
        tasks.length === 0 ? h("p", { className: "dtc-view-empty" }, "暂无任务；有派单和验收记录后将在这里显示。") :
            h(React.Fragment, null,
                h("p", { className: "dtc-view-caption" }, "已完成任务按验收时间从早到晚排列，其余任务在后。展开卡片可看汇报和验收意见。"),
                h("ul", { className: "dtc-recap-list" }, visibleTasks.map((entry) => h("li", { key: entry.task.id ?? entry.index }, h(RecapTask, { entry }))))),
        limit < tasks.length ? h("button", { type: "button", onClick: () => setLimit((count) => count + RECAP_PAGE_SIZE) }, `显示更多任务（${limit}/${tasks.length}）`) : null);
}

function TeamRecap({ team }) {
    const { members, tasks } = team;
    const model = React.useMemo(() => buildTeamRecap({ members, tasks }), [members, tasks]);
    return h("div", { className: "dtc-view-content" }, h(RecapOverview, { team, model }), h(RecapMembers, { members: model.members }), h(RecapTasks, { tasks: model.tasks }));
}

export { TeamRecap };
