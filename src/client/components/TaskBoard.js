// 展示四条任务泳道、只读任务详情和按任务推导的接力流图。
import { React, h } from "../runtime.js";
import { BOARD_LANES, BOARD_STATUS_LABELS, groupBoardTasks, boardDuration } from "../boardModel.js";
import { studioNodes } from "../studioModel.js";
import { RelayFlow } from "./RelayFlow.js";

function BoardTaskCard({ task, now, dissolvedAt }) {
    const title = task.subject || "未命名任务";
    const duration = boardDuration(task, now, dissolvedAt);
    const fields = [["任务书", task.brief], ["汇报", task.summary], ["上游衔接", task.upstreamSummary], ["验收意见", task.reviewNote]].filter(([, value]) => value);
    return h("details", { className: "dtc-board-card", "data-status": task.status },
        h("summary", null, h("span", { className: "dtc-board-taskline" },
            h("span", { className: "dtc-board-taskid" }, task.id || "无编号"),
            h("span", { className: "dtc-board-taskstatus" }, BOARD_STATUS_LABELS[task.status])),
        h("strong", { className: "dtc-board-title" }, title),
        h("span", { className: "dtc-board-taskline dtc-view-caption" },
            h("span", null, task.assignee || "未指定负责人"), h("span", null, `${task.status === "queued" ? "等待" : "耗时"} ${duration ?? "—"}`))),
        fields.length ? h("dl", { className: "dtc-board-details" }, fields.map(([label, value]) => h("div", { key: label }, h("dt", null, label), h("dd", null, value)))) :
            h("p", { className: "dtc-view-empty" }, "没有补充详情。"));
}

function TaskBoard({ team, members, tasks, activities, messages }) {
    const { lanes, unclassified } = React.useMemo(() => groupBoardTasks(tasks), [tasks]);
    const nodes = React.useMemo(() => studioNodes(members, activities, team.captainOnline), [members, activities, team.captainOnline]);
    const now = Date.now();
    return h("div", { className: "dtc-view-content" },
        h("section", { className: "dtc-view-block dtc-board", "aria-label": "任务状态泳道" },
            h("header", { className: "dtc-view-heading" }, h("h3", null, "任务看板"), h("span", { className: "dtc-kind" }, `${tasks.length} 项任务`)),
            h("p", { className: "dtc-view-caption" }, "点击卡片查看详情。完成泳道含灰色撤单记录。"),
            unclassified > 0 ? h("p", { className: "dtc-view-caption" }, `${unclassified} 条任务未提供可识别状态，未计入泳道。`) : null,
            h("div", { className: "dtc-board-lanes" }, BOARD_LANES.map(([id, label]) => {
                const cards = lanes.get(id);
                return h("section", { key: id, className: "dtc-board-lane", "data-status": id, "aria-label": `${label}：${cards.length} 项` },
                    h("h4", null, label, h("span", { className: "dtc-kind" }, String(cards.length))),
                    cards.length > 0 ? h("ul", null, cards.map((task, index) => h("li", { key: task.id || index },
                        h(BoardTaskCard, { task, now, dissolvedAt: team.dissolvedAt })))) : h("p", { className: "dtc-view-empty" }, "暂无任务"));
            }))),
        h(RelayFlow, { nodes, tasks, messages }));
}

export { TaskBoard };
