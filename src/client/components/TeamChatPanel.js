// 组装群聊面板，管理会话跟随、单队操作、花名册和消息流。
import { React, h } from "../runtime.js";
import { SEND_URL } from "../constants.js";
import { fetchJson, panelErrorText } from "../api.js";
import { memberWorkState, shortId } from "../utils.js";
import { useTeamState, useChatTail, useMountedSession } from "../hooks.js";
import { INITIAL_TEAM_SELECTION, teamPanelKey, teamRowIdentity, followPanelTeam, panelOutcome } from "../panelModel.js";
import { useAwaySummary } from "../panelActivity.js";
import { useTeamInteractions } from "../teamInteractions.js";
import { DTC_THEME_KEY, DTC_COMMAND_KEY, initialPanelTheme, readPanelPreference, writePanelPreference } from "../appearance.js";
import { EMPTY_CHAT_FILTER, MEMBER_ACTIVITY_LABELS, teamChatMetrics, recordTaskId } from "../chatModel.js";
import { useCelebration, useReviewCelebration, useCreationCelebration, CelebrationToggle, CelebrationBurst } from "../celebration.js";
import { PullModal } from "./PullSessionModal.js";
import { MemberDetail } from "./MemberDetail.js";
import { RoleAvatar, SessionBadge } from "./RoleAvatar.js";
import { ThemePicker, CommandDeck } from "./CommandDeck.js";
import { ChatFilters } from "./ChatFilters.js";
import { ChatStream } from "./ChatStream.js";
import { ChatComposer } from "./ChatComposer.js";
import { PendingReviewStack } from "./PendingReviewStack.js";
import { FilePreviewDrawer } from "./FilePreviewDrawer.js";
import { PanelOverlay } from "./PanelOverlay.js";
import { PanelActionDialog, TeamDeleteDialog } from "./PanelActionDialog.js";
import { TeamViewTabs, TeamViewPanel, initialTeamView, saveTeamView } from "./TeamViewTabs.js";
import { LiveStudio } from "./LiveStudio.js";
import { TaskBoard } from "./TaskBoard.js";
import { TeamRecap } from "./TeamRecap.js";

function PanelRoster({ members, tasks, activities, detail, toggle }) {
    return h("div", { className: "dtc-roster", "aria-label": "团队花名册" }, members.map((member) => {
        const selected = detail?.name === member.name;
        const activity = activities.get(member.name) ?? "idle";
        const legacyState = memberWorkState(member, tasks);
        const status = activity === "idle" && legacyState === "done" ? "done" : MEMBER_ACTIVITY_LABELS[activity];
        const fork = member.source === "fork" ? ` · fork 自 ${shortId(member.forkedFrom)}` : "";
        const error = member.lastError !== undefined ? ` · ${member.lastError}` : "";
        return h("button", {
            key: member.name, type: "button", className: "dtc-chip", "aria-expanded": selected,
            title: `${member.roleTitle ?? member.role} · ${status}${fork}${error}`,
            onClick: () => toggle(selected ? null : member.name),
        }, h(RoleAvatar, { role: member.role, activity, size: "small" }),
        h("span", { className: "dtc-chip-name" }, member.name),
        h(SessionBadge, { source: member.source }),
        member.source === "fork" ? h("span", { className: "dtc-fork-tag" }, "fork") : null,
        h("span", { className: "dtc-model" }, member.model ?? "默认模型"));
    }));
}

function PanelNotice({ notice, dismiss }) {
    if (!notice?.text) return null;
    return h("div", { className: "dtc-notice dtc-panel-notice", role: notice.error ? "alert" : "status", "data-tone": notice.error ? "error" : notice.warning ? "warning" : "success" },
        h("span", null, notice.text), h("button", { type: "button", onClick: dismiss, "aria-label": "关闭操作提示" }, "×"));
}

function AwaySummary({ summary }) {
    if (!summary) return null;
    return h("details", { className: "dtc-away" },
        h("summary", null, `你离开期间：${summary.reports} 条新汇报 / ${summary.pending} 个待审`),
        h("p", null, "新汇报按最近 200 条群聊消息统计。待审任务可在下方验收卡处理。"));
}

function TeamOverlay({ overlay, row, roster, modelDirectories, close, complete }) {
    if (!overlay) return null;
    if (overlay.kind === "pull") return h(PullModal, { row, close, Overlay: PanelOverlay, onDone: (result) => { close(); void complete("pull", result); } });
    if (overlay.kind === "preview") return h(FilePreviewDrawer, { key: overlay.path, workspace: row.workspace, path: overlay.path, close });
    return h(PanelActionDialog, { key: overlay.kind, action: overlay, row, roster, modelDirectories, close,
        onComplete: (kind, result) => { close(); void complete(kind, result); } });
}

function TeamChatBody({ row, teamKey, rootRef, openResource, modelDirectories, refreshState, celebrate, topLevelOverlayOpen }) {
    const [view, setView] = React.useState(initialTeamView);
    const viewPrefix = `dtc-view-${React.useId()}`;
    const [draftText, setDraftText] = React.useState("");
    const [sending, setSending] = React.useState(false);
    const [sendError, setSendError] = React.useState(null);
    const [detailMember, setDetailMember] = React.useState(null);
    const [overlay, setOverlay] = React.useState(null);
    const [collapsed, setCollapsed] = React.useState(() => readPanelPreference(DTC_COMMAND_KEY) === "1");
    const [filter, setFilter] = React.useState(EMPTY_CHAT_FILTER);
    const [jump, setJump] = React.useState(null);
    // 轮询留在四视图容器；切换视图时只卸载各自的内容与交互。
    const [chat, refreshChat] = useChatTail(row.workspace, row.id);
    useReviewCelebration(chat, celebrate);
    const actions = useTeamInteractions(row, refreshState, refreshChat);
    const members = React.useMemo(() => (Array.isArray(row.members) ? row.members : [])
        .filter((member) => typeof member?.name === "string" && member.name !== ""), [row.members]);
    const tasks = React.useMemo(() => (Array.isArray(row.tasks) ? row.tasks : [])
        .filter((task) => task && typeof task === "object" && !Array.isArray(task)), [row.tasks]);
    const roster = React.useMemo(() => members.filter((member) => member.status !== "removed"), [members]);
    const memberMap = React.useMemo(() => new Map(members.map((member) => [member.name, member])), [members]);
    const taskMap = React.useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);
    const metrics = React.useMemo(() => teamChatMetrics(roster, tasks), [roster, tasks]);
    const taskIds = React.useMemo(() => [...new Set([...taskMap.keys(), ...chat.messages.map(recordTaskId)].filter(Boolean))], [taskMap, chat.messages]);
    const summary = useAwaySummary(teamKey, rootRef, chat, metrics.pending.length);
    const readOnly = Boolean(row.dissolvedAt);
    const overlayOpen = overlay !== null && (!readOnly || overlay.kind === "preview");
    const openDialog = (kind, fields = {}) => {
        if (!readOnly || kind === "preview") setOverlay({ kind, ...fields });
    };
    const closeDialog = () => setOverlay(null);
    const chooseView = (id) => {
        if (id === view) return;
        closeDialog();
        setView(id);
        saveTeamView(id);
    };
    const onCancel = readOnly ? undefined : (task) => openDialog("cancel", { task });
    const onRemind = readOnly ? undefined : (task) => openDialog("ask", {
        member: task.assignee, message: `请更新任务 ${task.id}「${task.subject}」的进度。如有卡点，说一下需要什么支持。`,
    });
    const reportActions = { onPreview: (path) => openDialog("preview", { path }), onReview: readOnly ? undefined : actions.review, isReviewBusy: actions.isReviewBusy };
    const toggleCommand = () => {
        setCollapsed(!collapsed);
        writePanelPreference(DTC_COMMAND_KEY, collapsed ? "0" : "1");
    };
    const jumpToReview = (taskId) => {
        setFilter(EMPTY_CHAT_FILTER);
        setJump({ taskId });
    };
    const send = async () => {
        if (readOnly || !draftText.trim() || sending) return;
        setSending(true);
        setSendError(null);
        setJump(null);
        try {
            const body = await fetchJson(SEND_URL, {
                method: "POST", headers: { "content-type": "application/json" },
                body: JSON.stringify({ workspace: row.workspace, team: row.id, text: draftText }),
            });
            setDraftText("");
            void refreshChat();
            if (body.delivered !== true) setSendError(body.note ?? "队长会话不在线，消息已记入群聊流。");
        }
        catch (error) {
            setSendError(panelErrorText(error));
        }
        finally {
            setSending(false);
        }
    };
    const showDetail = roster.find((member) => member.name === detailMember);
    const chatView = view === "chat" ? h(React.Fragment, null,
        !readOnly ? h("div", { className: "dtc-team-actions", "aria-label": "团队操作" },
            h("button", { type: "button", onClick: () => openDialog("dispatch"), disabled: roster.length === 0, title: roster.length === 0 ? "请先添加成员" : undefined }, "＋ 新任务"),
            h("button", { type: "button", onClick: () => openDialog("hire") }, "造人"),
            h("button", { type: "button", onClick: () => openDialog("model"), disabled: roster.length === 0 }, "全队对齐模型"),
            h("button", { type: "button", onClick: () => openDialog("pull") }, "＋ 拉入会话")) : null,
        h(CommandDeck, { team: row, metrics, collapsed, onToggle: toggleCommand }),
        h(AwaySummary, { summary }),
        h(PendingReviewStack, { pending: metrics.pending, onJump: jumpToReview, reportActions, overlayOpen: topLevelOverlayOpen || overlayOpen }),
        h(PanelRoster, { members: roster, tasks, activities: metrics.activities, detail: showDetail, toggle: setDetailMember }),
        showDetail ? h(MemberDetail, {
            key: showDetail.name, row, member: showDetail, activity: metrics.activities.get(showDetail.name) ?? "idle",
            modelDirectories, openResource: (parentId, childId) => openResource?.(parentId, childId),
            onSaved: () => { setDetailMember(null); void actions.complete("saved", {}); }, close: () => setDetailMember(null),
            onHire: readOnly ? undefined : () => openDialog("hire", { role: showDetail.role }),
            onAsk: readOnly ? undefined : () => openDialog("ask", { member: showDetail.name }), onCancel,
            onFire: () => openDialog("fire", { member: showDetail.name }),
        }) : null,
        h(ChatFilters, {
            filter, setFilter: (next) => { setJump(null); setFilter(next); },
            members, activities: metrics.activities, taskIds, messages: chat.messages,
        }),
        h(ChatStream, { chat, filter, taskMap, memberMap, activities: metrics.activities,
            workTasks: tasks.filter((task) => task.status === "active" || task.status === "queued"), jump, reportActions, onCancel, onRemind }),
        sendError !== null ? h("div", { className: "dtc-banner", role: "alert" }, sendError) : null,
        !readOnly ? h(ChatComposer, { draft: draftText, setDraft: setDraftText, sending, onSend: send, members: roster, activities: metrics.activities, teamKey }) : null,
        overlayOpen ? h(TeamOverlay, { overlay, row, roster, modelDirectories, close: closeDialog, complete: actions.complete }) : null) : null;
    const viewContents = {
        chat: chatView,
        studio: h(LiveStudio, { team: row, members, tasks, activities: metrics.activities, chat }),
        board: h(TaskBoard, { team: row, members, tasks, activities: metrics.activities, messages: chat.messages }),
        recap: h(TeamRecap, { team: row }),
    };
    return h(React.Fragment, null,
        h(TeamViewTabs, { prefix: viewPrefix, view, onChange: chooseView }),
        readOnly ? h("p", { className: "dtc-muted dtc-archived-note" }, "该群聊已解散，仅供回看。") : null,
        h(PanelNotice, { notice: actions.notice, dismiss: actions.dismissNotice }),
        h(TeamViewPanel, { prefix: viewPrefix, view }, viewContents[view]));
}

function TeamChatPanel({ openResource, modelDirectories, sidebarRight, selectionMemory }) {
    const [state, refreshState] = useTeamState();
    const sessionId = useMountedSession(sidebarRight);
    const celebration = useCelebration();
    const confirmCreation = useCreationCelebration(state, sessionId, celebration.celebrate);
    const [selection, setSelection] = React.useState(() => selectionMemory?.current ?? INITIAL_TEAM_SELECTION);
    const [theme, setTheme] = React.useState(initialPanelTheme);
    const [createFor, setCreateFor] = React.useState(null);
    const [deleteTarget, setDeleteTarget] = React.useState(null);
    const [removedRows, setRemovedRows] = React.useState(() => new Set());
    const [notice, setNotice] = React.useState(null);
    const rootRef = React.useRef(null);
    const latestSession = React.useRef(sessionId);
    const rows = state.rows.filter((candidate) => !removedRows.has(teamRowIdentity(candidate)));
    const selected = state.loaded && (state.error === null || state.rows.length > 0) ? followPanelTeam(rows, sessionId, selection) : selection;
    const row = rows.find((candidate) => teamPanelKey(candidate) === selected.key);
    const rowIdentity = row ? teamRowIdentity(row) : null;
    const canConfirmDelete = row && deleteTarget?.identity === rowIdentity && deleteTarget.sessionId === sessionId;
    const canConfirmCreate = createFor !== null && createFor === sessionId;
    React.useLayoutEffect(() => {
        latestSession.current = sessionId;
        setCreateFor(null);
        setDeleteTarget(null);
    }, [sessionId]);
    React.useLayoutEffect(() => {
        if (!state.loaded) return;
        if (selectionMemory) selectionMemory.current = selected;
        if (selection !== selected) setSelection(selected);
    }, [state.loaded, selected, selection, selectionMemory]);
    const chooseTeam = (key) => {
        setDeleteTarget(null);
        setSelection({ sessionId, key, manual: true });
    };
    const changeTheme = (id) => {
        setTheme(id);
        writePanelPreference(DTC_THEME_KEY, id);
    };
    const onCreated = async (kind, result) => {
        if (latestSession.current === sessionId) {
            setCreateFor(null);
            setNotice(panelOutcome(kind, result));
            confirmCreation(result.team);
        }
        const snapshot = await refreshState();
        if (latestSession.current !== sessionId) return;
        const created = snapshot?.rows.find((candidate) => candidate.id === result.team?.id && candidate.captainSessionId === result.team?.captainSessionId);
        if (created) chooseTeam(teamPanelKey(created));
    };
    const onDeleted = (result) => {
        // 请求成功后即排除被删除的那一代团队，刷新失败也不会把旧记录留在选择器里。
        setRemovedRows((previous) => new Set([...previous, deleteTarget.identity]));
        setDeleteTarget((current) => current === deleteTarget ? null : current);
        setNotice(panelOutcome("delete", result));
        void refreshState();
    };
    return h("div", { className: "dtc-root", "data-dtc-theme": theme, ref: rootRef, onPointerDownCapture: celebration.unlock, onKeyDownCapture: celebration.unlock },
        h(CelebrationBurst, { burst: celebration.burst }),
        h("div", { className: "dtc-toolbar" },
            rows.length > 0 ? h("select", {
                className: "dtc-team-picker", "aria-label": "选择团队", value: row ? selected.key : "", onChange: (event) => chooseTeam(event.target.value),
            }, h("option", { value: "", disabled: true }, "选择群聊"), rows.map((candidate) => h("option", {
                key: teamPanelKey(candidate), value: teamPanelKey(candidate),
            }, `${candidate.name}（${candidate.workspace.length > 28 ? candidate.workspace.slice(-28) : candidate.workspace}）`))) : null,
            row ? h("button", { type: "button", title: `删除群聊「${row.name}」`, onClick: () => setDeleteTarget({ identity: rowIdentity, sessionId }) }, "删除群聊") : null,
            h(ThemePicker, { theme, onChange: changeTheme }),
            h(CelebrationToggle, { enabled: celebration.enabled, reduced: celebration.reduced, toggle: celebration.toggle }),
            h("button", { type: "button", onClick: refreshState }, "刷新"),
            h("button", { type: "button", disabled: sessionId === null, title: sessionId === null ? "请先打开要担任队长的会话" : undefined, onClick: () => setCreateFor(sessionId) }, "＋ 新建群聊")),
        state.error !== null ? h("div", { className: "dtc-banner", role: "alert" }, state.error) : null,
        h(PanelNotice, { notice, dismiss: () => setNotice(null) }),
        row ? h(TeamChatBody, { key: selected.key, row, teamKey: selected.key, rootRef, openResource, modelDirectories, refreshState,
            celebrate: celebration.celebrate, topLevelOverlayOpen: Boolean(canConfirmDelete || canConfirmCreate) }) :
            h("div", { className: "dtc-empty" }, !state.loaded ? "正在读取团队状态…" : rows.length > 0
                ? "当前会话没有群聊。可从上方选择团队，或新建群聊。" : "还没有群聊团队。点击「新建群聊」，当前会话将担任队长。"),
        canConfirmDelete ? h(TeamDeleteDialog, { key: rowIdentity, row, close: () => setDeleteTarget(null), onComplete: onDeleted }) : null,
        canConfirmCreate ? h(PanelActionDialog, {
            action: { kind: "create" }, captainSessionId: sessionId, close: () => setCreateFor(null), onComplete: onCreated,
        }) : null);
}

export { TeamChatPanel };
