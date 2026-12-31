# dsh-group-chat

<div align="center">

**Turn any DeepSeek Harness session into a chat-room development team.**

[English](README.md) · [简体中文](README_ZH.md)

![dsh-group-chat — group chat panel in DeepSeek Harness: role roster, KPI command deck and structured report cards](assets/readme/hero.png)

[![License: MIT](https://img.shields.io/badge/license-MIT-3DA639?style=flat-square)](LICENSE)
[![DSH host: 0.4.0-rc.1](https://img.shields.io/badge/DSH%20host-0.4.0--rc.1-4C6EF5?style=flat-square)](compatibility.json)
![Status: v1.0 released](https://img.shields.io/badge/status-v1.0%20released-2F9E44?style=flat-square)
[![Roles: 9](https://img.shields.io/badge/roles-9-0CA678?style=flat-square)](#roles)
[![Themes: 4](https://img.shields.io/badge/themes-4-F08C00?style=flat-square)](#themes)
[![Tools: 12](https://img.shields.io/badge/tools-12-4C6EF5?style=flat-square)](#tools)

</div>

> **Status — v1.0 released.** All five v1.0 packages (A–E) are delivered. The panel ships **four views** — Group Chat, Live Studio, Task Board and War Report — plus inline review, file preview / Git Diff drawer, a perspective-layered pending-review stack, visual control forms, timeout reminders, an away summary, group-chat deletion, and pull-as-join / pull-as-fork. Backend: 12 `devteam_*` tools and 18 panel routes; **85/85** backend self-checks and **40/40** unauthenticated HTTP smoke probes pass on the running host (2026-12-30). See the [v1.0 capability map](#v10-capability-map).

## What is it?

**dsh-group-chat** is a plugin for **DeepSeek Harness (DSH)**: it turns any DSH session into the **leader** of a multi-role development team and gives that team a **group-chat panel** as its workspace.

You always talk to the leader. The leader turns your request into task briefs, dispatches them to the right roles (frontend, backend, QA, auditor, docs writer, …), reviews what members report back, and reports to you in the group chat. Every member is a real DSH session with its own role persona, its own model and its own queue: tasks sent to a busy member wait in FIFO (first in, first out) order and the next queued task is released automatically when the current report is accepted. Members can also align directly with each other at the execution level — `devteam_peer` messages appear as 互聊 (peer chat) bubbles in the same stream; the right to assign work stays with the leader.

| | |
|---|---|
| **Leader** | Any DSH session — you keep talking to it as usual; it plans, dispatches, reviews and reports. |
| **Members** | Durable DSH sessions (one per role), or already-open sessions pulled into the team — either as themselves (`mode: 'join'`, the default) or as a forked copy (`mode: 'fork'`). |
| **Panel** | The **群聊** (Chat) tab in the right sidebar, with four views: Group Chat, Live Studio, Task Board and War Report. |
| **State** | `<workspace>/.dev-team/<teamId>/` — `team.json` + `chat.jsonl`. |
| **Host** | DeepSeek Harness 0.4.0-rc.1 (verified — see [Compatibility](#compatibility)). |

## Why dsh-group-chat?

Built-in sub-agents mix planning and execution in one conversation, and the main agent often ends up doing the work itself. dsh-group-chat separates the two:

- **A leader that leads and does not edit.** Creating a team disables the leader session's `edit`, `write` and `apply_patch` — the **write lock**. From then on the only way for the leader to change a file is to write a task brief and dispatch it. The lock is released when the team is dissolved, or when `team/delete` removes the team (forced or not, under the same release rules as dissolve).
- **A team you can see and talk to.** Dispatches, reports, reviews, direct messages, leader announcements and member peer chat all land in one continuous stream in the right sidebar instead of being scattered across separate transcripts.
- **Members are sessions, not function calls.** Each member is a durable DSH session with a role persona, a per-member switchable model and a persistent queue. You can also pull an already-open session into the team as itself (no history copy, no fork) or as a forked copy (an independent new session).
- **Members coordinate without going through you every time.** Members use `devteam_peer` to align with teammates on interface fields, contracts, error codes, data formats, sequencing or test data (native `send_message` also reaches teammates, but only `devteam_peer` is recorded in the chat log). Re-assigning tasks or changing acceptance criteria is forbidden — that stays with the leader and you.
- **FIFO queueing, automatic release on acceptance.** `devteam_dispatch` always queues. An idle member starts immediately; a busy member works through its queue in order; an `accepted` review releases the next task at the head of the queue.
- **Lightweight by design.** No plan-approval ceremony, no dependency DAG (directed acyclic graph), no mandatory quality gates. Task brief → report → accept or send back. For a full gated pipeline use [`@nanmicoder/dsh-agent-teams`](https://github.com/NanmiCoder/dsh-agent-teams) — dsh-group-chat is its lighter, chat-first sibling and reuses its web-route and storage primitives under MIT.

## Features

### Group chat workspace

- **Four views in one tab.** **Group Chat (群聊)**, **Live Studio (实时研发办公室)**, **Task Board (任务看板)** and **War Report (战报复盘)** share one toolbar and remember the last selected view in the browser.
- **Group Chat (群聊).** Cross-workspace team picker that follows the current session's team, leader online/offline indicator, a collapsible KPI command deck (progress ring, active members, pending reviews, queue depth), a pending-review stack, a roster strip with nine vector role avatars plus status rings (`active` pulse, `reported` breathing ring, `queued` dashed ring, idle quiet ring; pulled-in members wear a 🔗 badge), structured report cards, a live work strip, type/member/task filters, keyword search with highlight, `@` mention autocomplete, member detail with per-member model switching, a simplified pull-session dialog, a group-chat delete entry and four themes.
- **Inline review.** Report cards — and the pending-review stack — carry **通过** (accept) and **打回** (send back) buttons. Sending back requires a note, which is delivered as the revision instruction; both actions go through the same validation and state machine as the leader's `devteam_review` route. Accepting releases the member's next queued task.
- **Pending-review stack.** Pending reports sit above the stream as a perspective-layered card stack (`待你拍板 · N 项`): **‹ / ›** step between reports, **展开详情 / 收起详情** toggles the full report, and **定位到汇报** jumps to the card in the stream. Keyboard shortcuts work only while the stack is visible in Group Chat with at least one pending report, no dialog or popup is open, focus is not inside an input, textarea, select or editable element, no IME composition is in progress, and Ctrl / Meta / Alt is not held: **J** / **K** step to the next / previous report (same cyclic order as ‹ / ›, keeping the `N/M` counter in sync; with a single pending report they do nothing), **A** accepts the currently displayed report (same lock and validation as **通过**; it does nothing while a revision draft is being edited and never overwrites that draft), and **R** opens and focuses the current report's **返工意见（必填）** note field (sending back still requires a non-empty note). Held keys repeat only J/K.
- **File preview and Git Diff drawer.** Clicking a changed-file chip on a report card (or a file path in a message) opens a read-only drawer that shows the file content or its Git diff inside the workspace; sensitive files and paths outside the workspace are refused.
- **Live work strip and timeout reminder.** Active tasks are listed at the end of the stream with elapsed time updating every second; queued tasks are collapsed under 「N 项排队中」. A task that has been active for **20 minutes without progress** is shown as 「已作业 N 分钟，可能卡住」 with a **催办** button that opens the ask form prefilled for that task's assignee. **撤单** (cancel) is available on active and queued tasks.
- **Away summary.** When you have been away for **5 minutes or more**, returning to the panel shows 「你离开期间：N 条新汇报 / M 个待审」 whenever there are new reports or pending reviews; it is a collapsible line and never interrupts.
- **Visual control forms.** The panel's forms cover **新建群聊** (name, description, optional preset role members; the current session becomes leader), **造人** (hire: name, role, optional model), **＋ 新任务** (dispatch), **撤单** (cancel with optional reason), **全队对齐模型** (one model for all idle members, busy ones skipped), **催办 / 直聊** (ask), and **退休成员** (retire). Member detail can switch one member's model, open the hire/ask forms, and — for an active member of a team that has not been dissolved — open the **退休成员** confirmation dialog: it names the member, warns that the action is irreversible and that active tasks are cancelled automatically while queued tasks stay for reassignment, offers an optional reason, and submits `POST member/fire` with `{ name, reason? }`; on success the backend report is shown and the state and chat stream refresh, while failures stay in the dialog. The leader can still retire a member with `devteam_fire`.
- **Group-chat deletion.** The toolbar's **删除群聊** button asks for confirmation (the dialog warns that tasks and chat history are removed permanently). Only when the server answers `409` with `code: 'team-busy'` does a second confirmation offer **强制删除** (`force: true`); the panel never retries automatically. Deleting releases the leader's write lock under the same rules as dissolve.
- **Pull a session — join or fork.** The **＋ 拉入会话** dialog has a single dropdown of live sessions, a radio for **挪用会话本体** (`mode: 'join'`, the default — the open session itself joins, no history copy) or **复制进来** (`mode: 'fork'` — a forked copy becomes the new member), and an **添加** button. Name defaults to the session title and role defaults to 「通用协作者」 (generic collaborator).
- **Live Studio (实时研发办公室).** A real-time development office: dynamic vector workstations for the members and the leader, six-state desk animations, light-beam fly-lines from the leader to working or pending desks, and a replay of today's timeline (play, pause, seek). Archived teams render as a read-only snapshot.
- **Task Board (任务看板).** Tasks in four swimlanes — 待派 / 排队, 作业中, 待验收, 完成 — plus an SVG (scalable vector graphics) relay-flow graph derived from the tasks. Cards open read-only details; cancelled tasks stay grey in the 完成 lane.
- **War Report (战报复盘).** A retrospective with overview metrics, per-member results and task details, and an **导出战报（Markdown）** button that downloads the Markdown produced by `GET /export`.
- **Sound and confetti.** Accepted reviews and newly created teams trigger a short celebration (sound and confetti), on by default. The toolbar toggle (音效/彩带) is persisted in the browser; when the system prefers reduced motion the effect is automatically muted and no confetti is shown; the burst never blocks clicks.
- **Member peer chat.** Every `devteam_peer` message is appended to the chat log and shown as a 互聊 (peer chat) bubble; native `send_message` works too but is not logged (see [Known limitations](#known-limitations)).
- **Structured report cards.** Every `devteam_report` renders as a card with a per-criterion checklist, changed-file list, a highlighted upstream-impact strip and a risk block (plain-text fallback if parsing fails).
- **Session-following team selection.** When the current session leads an active team the panel selects that team; when it does not, the previously selected team stays; a manual selection is remembered.

### 团队如何运转 · How the team works

- **Leader write lock.** Creating a team disables the leader session's `edit`, `write` and `apply_patch` tools. The leader keeps read, search and shell tools for verification only; any change has to go through task briefs. The lock is persisted (`writeLock` in `team.json`). After a host restart or plugin reload it is **re-attached lazily** on the leader's next `devteam_*` tool call, leaving a short window before that call (see [Known limitations](#known-limitations)). Write-lock entries are keyed by the session's canonical id, so a renewed session does not get a second lock. It is released by `devteam_dissolve` or by `team/delete` (forced or not).
- **Members are durable DSH sessions.** A member's child session is created lazily at its first dispatch (hiring alone does not create one), gets its role persona from `roles/*.md`, and resumes on its next task. Members see `devteam_report`, `devteam_peer` and general tools (including native `send_message` and `list_agents`, for teammate coordination only). The ten leader tools and both delegation tools — `subagent` and `subagent_fork` — are filtered out, so a member cannot dispatch, review, spawn sub-agents or fork.
- **Members can peer-chat — execution level only.** `devteam_peer` takes `{ to, content }` (`to` is the teammate's name; `content` is at most 4000 characters, counted as Unicode code points — an emoji counts as one). The team must be active and `to` must be a non-removed teammate other than the sender. The message is appended as `{ from, to, kind: 'peer', content }` to `chat.jsonl` before delivery: an idle teammate is steered awake immediately (outside its task queue); a busy teammate gets it after its current step; an offline or session-less teammate leaves it in the chat log only. Native `send_message` also works — find the teammate with `list_agents` (name `agent-N`, description `dev-team:<teamId>:<member>`) — but it bypasses `chat.jsonl` and the 4000-character check (see [Known limitations](#known-limitations)). Allowed topics are execution details only: interface fields, contracts, error codes, data formats, sequencing, component ownership, test data. Members must not assign tasks or change acceptance criteria, boundaries or priority: answer 「这要队长定」 and report it in `devteam_report`; stop after two rounds without a conclusion and report to the leader. Conclusions belong in `devteam_report`; peer chat never replaces reporting and review. `devteam_peer` is member-only; the leader uses `devteam_ask`.
- **Pull a session — join or fork.** `devteam_pull` (`mode: 'join'`, the default) or the panel's **＋ 拉入会话** dialog brings an open DSH session into the team as itself without copying or forking its history; that session keeps doing its own work and receives team briefs in the same conversation, and the member is marked 「本体」 (with a 🔗 badge). `mode: 'fork'` forks a copy into a new member session instead. The source session must be open in the current host process.
- **Session renewal has a fallback.** If a member's session is renewed under a new id, `canonicalSessionId` maps it back to the member record and the next report heals the stored id — queue and history are unaffected.
- **FIFO queue and automatic release.** Each member has one queue. `devteam_dispatch` always enqueues; only idle members start immediately. An `accepted` review releases the next task; `revision` returns the task to the member with your note.
- **Direct messages and nudges.** `devteam_ask` sends a message without creating a task: steering for a working member, a wake-up for an idle one; every message is recorded as a direct bubble in the group chat. Panel entries include the member detail's **催办 / 直聊** button and the work strip's **催办** button for stalled tasks.
- **Everything is on disk.** Roster, tasks, queues and the full chat stream (including `devteam_peer` messages) live in `<workspace>/.dev-team/<teamId>/`, so refreshing the page, switching sessions or restarting the host never loses a team.

## v1.0 capability map

Everything below is **delivered in v1.0**. All three screenshots are **1:1 native-pixel crops of the plugin panel only** — click to zoom for details.

| Capability | Status | What it brings |
|---|---|---|
| **A · Group Chat core** | Delivered | Leader / member sessions, nine role personas, task briefs, FIFO queue, review, group chat stream, structured report cards, four themes, filters/search, `@` mentions, member model switching. |
| **B · Panel experience** | Delivered | Role avatars with state rings, collapsible KPI deck, pending-review stack, live work strip, task/member filters, keyword search, `@` autocomplete, member detail. |
| **C · Group-chat actions** | Delivered | Inline accept / send back, file preview and Git Diff drawer, timeout reminder, away summary, visual control forms (new team, hire, fire, dispatch, cancel, team model alignment, ask), group-chat deletion with confirmation and force confirmation on `409 team-busy`, session-following team selection. |
| **D · Live Studio, Task Board & Relay Flow** | Delivered | Real-time development office with vector workstations, six-state animations, light beams and today's timeline replay; four-swimlane task board; SVG relay-flow graph. |
| **E · War Report** | Delivered | Retrospective view with Markdown export (`GET /export`), plus sound/confetti celebrations with a persisted toggle and reduced-motion fallback. |
| **Pull a session — join or fork** | Delivered | `devteam_pull` and `POST member/pull` accept `mode: 'join'` (default) or `'fork'`; the panel dialog offers both and defaults to join. |

![dsh-group-chat v1.0 showcase, three panels side by side: Live Studio workstations, four-swimlane Task Board with relay-flow graph, and War Report retrospective](assets/readme/showcase-views.png)

![dsh-group-chat v1.0 showcase: inline accept/send-back review on a pending report and the changed-file preview drawer](assets/readme/showcase-review.png)

## Known limitations

These are known boundaries of the v1.0 code — not features waiting to be delivered.

- **Native `send_message` is not written to the chat log.** Members can use DSH's native `send_message` to reach the leader or other members in the same delegation tree. Those messages are not written to `chat.jsonl`, do not appear in the panel, and are not subject to `devteam_peer`'s 4000-character limit. Only `devteam_peer` messages become auditable 互聊 bubbles — use `devteam_peer` when a record is needed.
- **`devteam_peer` can wake an idle teammate, and has no rate limit.** An idle member that receives a `devteam_peer` message is steered awake directly (outside its task queue); a busy one gets it queued. Cross-team messaging is not possible (the recipient must belong to the sender's team), but peer messages have no send-rate limit. 「Execution-level only」 is a protocol rule enforced by the leader at review, not a quota.
- **The leader write lock is attached lazily.** The lock is persisted (`writeLock: true` in `team.json`) and re-attached at team creation, or on the leader's first `devteam_*` tool call after a DSH restart / plugin reload. Between the restart / reload and that call there is a short window in which the leader session's write tools are not yet disabled. Write-lock entries are keyed by the session's canonical id, so a renewed session does not get a duplicate lock.
- **Protocol rules are not a sandbox.** 「Execution-level only」 peer chat and "report only through `devteam_report`" rely on the leader protocol, leader review and role personas — not on a technical sandbox. The technical guardrails are the tool filter (members have no leader tools and no `subagent` / `subagent_fork`) and the write lock.

## Install

**Requirements**

- DeepSeek Harness **0.4.0-rc.1** (the only verified host; see [Compatibility](#compatibility))
- DSH Desktop or DSH Web — the panel is a right-sidebar tab

### From GitHub (recommended)

```sh
# Replace "desktop" with the DSH profile you want to install into
dsh plugin --profile desktop add github:dunkplus/dsh-group-chat
```

The `dsh` CLI delegates installation to pnpm, so `pnpm` must be reachable on `PATH`.

In DSH Desktop you can do the same from **Settings → Plugins → Add plugin** and give it `github:dunkplus/dsh-group-chat` (or `https://github.com/dunkplus/dsh-group-chat`).

Then **restart DSH** and make sure **dsh-group-chat** is enabled in **Settings → Plugins**. Installing the bundle adds its client entry automatically; the panel tab is built when the host starts.

### From source (for development)

```sh
git clone https://github.com/dunkplus/dsh-group-chat.git
cd dsh-group-chat
node scripts/build-client.mjs        # rebuild lib/client.js from src/client/
node scripts/verify-backend.mjs      # backend self-tests
```

Add the folder to a DSH profile (**Settings → Plugins → Add plugin** with the local path, or `dsh plugin --profile desktop add ./dsh-group-chat`), restart DSH and refresh the page. Requires Node.js `^22.19.0` or `>=24` (declared in `engines`).

## Quick start

1. **Create a team.** In any session, just ask in plain language:

   > 建一个开发群聊团队，叫「官网改版」，成员：前端、后端、测试、审计、文档。

   The leader calls `devteam_create_team` with that roster, the session gets the write lock, and the team is written to `.dev-team/<teamId>/`. You can also create a team from the panel's **＋ 新建群聊** form: name, description, and optional preset role members.

2. **Open the chat panel.** Right sidebar → **群聊** (Chat). The tab is registered automatically; if the right sidebar is collapsed when the current session leads a team, the panel switches to the chat tab on its own.

3. **Let the leader lead.** From now on you talk to the leader. The leader answers you in the chat (`devteam_say`), dispatches task briefs (`devteam_dispatch`), and nudges members when they are needed. Members may also align with each other directly (`devteam_peer`); those messages show up as 互聊 bubbles in the same stream.

4. **Review.** Each `devteam_report` lands in the chat as a structured report card. Give your verdict through the leader, who records it with `devteam_review` (`accepted` or `revision` with a note). The card also carries inline **通过** / **打回** buttons; sending back requires a note. The leader still records reviews with `devteam_review` — both paths drive the same state machine.

5. **Grow or trim the team.** Use the **＋ 拉人会话** button (or `devteam_pull`) to bring an open session in as a member, `devteam_hire` to add a role, `devteam_fire` to retire one. Queue anything else with `devteam_dispatch` — it waits its turn.

6. **Dissolve or delete.** `devteam_dissolve` ends the team: the record becomes a read-only archive that stays viewable in the panel, the leader session's write tools are restored, and the session can start a new team. To remove a team completely, use the toolbar's **删除群聊** entry (confirm; a second confirmation offers **强制删除** only when the team still has unfinished work, `409 team-busy`), or call `POST team/delete`. A team that still has unfinished work needs `force: true`.

An illustrative loop:

```text
you ──▶ leader (this session, write-locked)
          │  devteam_dispatch(backend, "Add the pricing API")
          ▼
        backend ──┬── devteam_peer(qa, "orders 接口新增 status 字段，枚举见任务书 §2")   ← 互聊 · execution-level only
          │       └── devteam_report(t1, summary, changed_paths, upstream_impact, risks)
          │  devteam_review(t1, accepted)  ──▶ next queued task released automatically
          ▼
        auditor ── devteam_report(t2, …)  ──▶ you tell the leader → devteam_review(t2, accepted)
```

## Roles

Nine role personas ship in [`roles/`](roles/). The leader protocol seats five **core** roles when a team is created; the four **template** roles are hired on demand (`devteam_hire`, or the panel's **造人** form). Any other role name is accepted too — the member gets a generic collaborator persona. In a live group chat, an active member's detail offers **退休成员** with a confirmation dialog; the leader can also retire a member with `devteam_fire`.

| Role id | Role | What it owns | Seat |
|---|---|---|---|
| `frontend` | 前端工程师 · Frontend Engineer | Pages, components, interactions, state management, front-end integration | Core |
| `backend` | 后端工程师 · Backend Engineer | APIs, service layer, data access, integration support | Core |
| `qa` | 测试工程师 · QA Engineer | Test cases, functional verification, regression runs, defect reports | Core |
| `auditor` | 代码审计员 · Code Auditor | Security, convention and architecture-compliance review of a given change | Core |
| `docs-writer` | 文档工程师 · Docs Writer | API docs, changelogs, guides, report material | Core |
| `ui-ux` | UI/UX 设计师 · UI/UX Designer | Interface specs, interaction flows, visual specs, usability; delivers specs, not code | Template |
| `dba` | 数据库工程师 · DBA | Schema review, migrations, indexes and slow queries, data security | Template |
| `devops` | DevOps 工程师 · DevOps Engineer | Build / deploy scripts, CI, environment configuration, runtime operations | Template |
| `architect` | 架构师 · Architect | Technology selection reviews, module boundaries, ADRs, design gates; delivers plans and reviews, not business code | Template |

- Role ids are resolved exactly first, then through aliases (`前端`, `后端`, `测试`, `审计`, `文档`, `设计`, `数据库`, `运维`, `架构师`, …), then fall back to a generic collaborator.
- A role is just a Markdown file with a shared structure (who you are, work discipline, report format). To add a template, follow [`roles/README.md`](roles/README.md).
- What keeps a member inside its lane: its role persona, the boundary written into each task brief, the "execution-level only" peer-chat rules, and the in-panel "only report to the leader" rule.

## Tools

Twelve `devteam_*` tools: ten for the leader and two for members (`devteam_report`, `devteam_peer`). Names below match the source exactly.

| Tool | Caller | What it does |
|---|---|---|
| `devteam_create_team` | Leader | Create a team and make this session its leader. `name` (defaults to the session title), `description`, `roster` of `{ name, role, model?, reasoningEffort? }`. Members' child sessions are created lazily at first dispatch. Turns on the write lock. |
| `devteam_dissolve` | Leader | Dissolve the team: release the write lock, turn the record into a read-only archive. The session can then create a new team. |
| `devteam_hire` | Leader | Add a role member: `name`, `role`, optional `provider`, `model`, `reasoningEffort`. No child session until the first dispatch. |
| `devteam_fire` | Leader | Retire a member: `name`, optional `reason`. Interrupts its child session; its queued tasks stay and can be reassigned. |
| `devteam_pull` | Leader | Pull an open session into the team: `session`, optional `mode` = `'join'` (default — the open session itself joins, no history copy) or `'fork'` (a forked copy becomes a new member session), optional `name`, `role`. The source session must live in the current host process. |
| `devteam_dispatch` | Leader | Dispatch a task: `member`, `subject`, `brief`, optional `upstream_summary`. Always enqueued; starts immediately if the member is idle, waits FIFO otherwise. The brief must be self-contained — members do not see your project context. |
| `devteam_review` | Leader | Record a verdict on a reported task: `task_id`, `verdict` = `accepted` or `revision`, `note`. `accepted` releases the member's next queued task; `revision` returns the task to the member with your note. |
| `devteam_ask` | Leader | Ask a member or send extra instruction without creating a task: `member`, `message`. Steers a running member, wakes an idle one; recorded in the chat as a direct message. |
| `devteam_say` | Leader | Publish a message from the leader to the group chat: `message`. |
| `devteam_status` | Leader | Snapshot: members with their active task and queue length, recent tasks, and the pending-review list. |
| `devteam_report` | **Member only** | Report a task result: `task_id`, `summary`, `changed_paths`, `upstream_impact` (required), optional `risks`. Moves the task to *reported* and notifies the leader. |
| `devteam_peer` | **Member only** | Message a teammate directly for execution-level alignment: `to` (teammate's name), `content` (≤ 4000 characters, counted as Unicode code points). The message is written to the chat stream as a `peer` entry and shown as a 互聊 (peer chat) bubble. Idle teammate → delivered at once (steered, wakes it); busy → queued after its current step; offline or no session → chat log only. Over the limit the call is refused with the current character count. Not a task assignment: scope, acceptance criteria, boundaries and priority stay with the leader. |

Notes:

- Members see `devteam_report` and `devteam_peer` plus the general tools. The ten leader tools and both delegation tools — `subagent` and `subagent_fork` — are removed from the member's tool set; the native `send_message` and `list_agents` stay, for peer coordination only (native `send_message` is not logged in `chat.jsonl` — see [Known limitations](#known-limitations)). A member cannot dispatch work, review, or spawn sub-agents or forks.
- `devteam_peer` is member-only: the leader calls `devteam_ask`, and a `devteam_peer` call from the leader is rejected with a pointer to `devteam_ask`.
- The panel routes drive the same state machine as the tools (team creation, model alignment, hire / fire, dispatch / cancel, review, ask, delete), so a verdict or change made through a route is indistinguishable from one made by the leader. Panel entries exist for team creation, hire, fire, dispatch, cancel, model alignment, ask, pull, delete, export and inline review; the **退休成员** dialog posts to `member/fire`.
- Peer chat is coordination, not command: members cannot change a task's scope, acceptance criteria or priority for each other — the leader protocol requires the leader to reject at review any peer agreement that goes beyond the task brief. Only `devteam_peer` messages are recorded in `chat.jsonl`; native `send_message` stays outside the chat log.

## Themes

Four themes are built into the panel today. Switch from the panel toolbar — the choice is persisted in the browser and falls back to the default when unreadable. All colors are CSS variables defined per `[data-dtc-theme="…"]`, and the panel follows the host's light / dark setting.

| Theme | Id | Character |
|---|---|---|
| **Porcelain Glass** · 瓷雾玻璃 | `porcelain` | **Default.** Frosted glass with soft glow. |
| **Cyber** · 赛博指挥舱 | `cyber` | Deep-space dark ground, radar grid, neon status beams. |
| **Pixel** · 像素工坊 | `pixel` | Retro pixel borders, warm palette. |
| **Zen** · 极简纸感 | `zen` | Low-distraction paper look, high contrast. |

## Views

| | View | Status | Highlights |
|---|---|---|---|
| A | **Group Chat** | **Delivered** | Nine inline-SVG role avatars (`</>` frontend, ⚙ backend, ✓ QA, 🛡 auditor, 📝 docs, 🎨 UI/UX, 🛢 DBA, 🚀 DevOps, 📐 architect, plus a generic avatar for custom roles), each with its own gradient. Status rings follow member activity: flowing pulse for `active`, purple breathing ring for `reported`, amber dashed ring for `queued`, quiet ring for idle; pulled-in members wear a 🔗 badge. Collapsible KPI command deck, perspective-layered pending-review stack with inline **通过 / 打回** and **J/K/A/R** keyboard shortcuts, grouped bubbles, structured report cards with checklist / changed-file list / upstream-impact strip / risk block, file-preview / Git Diff drawer, live work strip with 20-minute stall hint and **催办**, away summary, type + member/task filters (including the 互聊 peer type), keyword search with highlight, `@` autocomplete popup, member detail with per-member model switching and the **退休成员** confirmation dialog, simplified pull-session dialog, group-chat delete entry, sound/confetti toggle, four themes. |
| B | **Live Studio** | **Delivered** | A real-time "development office": dynamic vector workstations for members and the leader, six-state animations, light-beam fly-lines to working or pending desks, and a replay of today's timeline (play / pause / seek). Archived teams render as a read-only snapshot. |
| C | **Task Board & Relay Flow** | **Delivered** | Tasks in four swimlanes (待派 / 排队, 作业中, 待验收, 完成; cancelled cards stay grey in 完成), an SVG relay-flow graph derived from tasks, and read-only task details. |
| D | **War Report** | **Delivered** | A retrospective of the run with overview metrics, per-member results and task details, plus Markdown export through `GET /export` (**导出战报（Markdown）**). |


## Security

- **Leader write lock.** `devteam_create_team` and the panel's team creation restrict the leader session's tools so that `edit`, `write` and `apply_patch` are disabled. The leader keeps read / search / shell tools for verification only. The lock is stored as `writeLock` in `team.json` and released by `devteam_dissolve` — or by `team/delete` (forced or not), which removes the team entirely under the same release rules as dissolve. After a host restart or plugin reload the lock is re-attached lazily, on the leader's first `devteam_*` tool call; the short window before that call is listed under [Known limitations](#known-limitations). Write-lock entries are keyed by the session's canonical id, so a renewed session does not get a second lock.
- **Write lock is a guardrail, not a sandbox.** The leader still runs commands for verification (as does every member inside its role). The lock exists to stop the leader from bypassing its team, not to contain a hostile model; the real boundary for a member is its task brief and role persona.
- **Members cannot dispatch or delegate up.** Member sessions get `devteam_report` and `devteam_peer` plus general tools. All ten leader tools and both delegation tools — `subagent` and `subagent_fork` — are filtered out, so a member cannot dispatch tasks, change verdicts, spawn sub-agents or fork further sessions. Native `send_message` and `list_agents` stay available, but only for execution-level coordination with teammates; native `send_message` is not written to `chat.jsonl` (see [Known limitations](#known-limitations)).
- **Peer chat is validated and recorded.** `devteam_peer` checks, inside the team lock, that the sender is a registered member of an active team, that the recipient is a non-removed teammate other than the sender, and that the content is non-empty and at most 4000 characters — counted as Unicode code points, so an emoji is one character; over the limit the call is refused with the current count (`直聊内容超过上限 4000 字符（当前 N 字符），请精简后再发`). The `peer` entry `{ from, to, content }` is appended to `chat.jsonl` before delivery, so every `devteam_peer` message is visible in the panel and auditable; an offline or session-less recipient leaves the message in the chat log only. A call from the leader is rejected. (Native `send_message` is not recorded — see [Known limitations](#known-limitations).)
- **Peer chat cannot re-plan the work.** Members may align only on execution details (interface fields, contracts, error codes, data formats, sequencing, component ownership, test data). Assigning tasks to each other or changing acceptance criteria, boundaries or priority is forbidden; conclusions must go into `devteam_report`, and the leader rejects at review anything agreed beyond the task brief. This is a protocol rule enforced by the leader's review, not a technical sandbox.
- **Page-only local routes.** Every `/plugins/dev-team-chat/*` route (18 today) accepts only same-origin requests from the DSH page (origin / referer / host checks). If the host's authentication service is unavailable the routes fail closed (503). `curl` and other non-page clients get `401` by design.
- **Team deletion is scoped to team state.** `team/delete` removes only the team's directory inside the workspace state root: a path that resolves outside it (for example through a symlink) is refused with `403`. Before deleting, it best-effort interrupts the team's member child sessions (pulled-in session-as-itself members are not interrupted) and releases the leader's write lock under the same rules as dissolve. An active team with unfinished tasks or active members requires `force: true` and otherwise returns `409 { code: 'team-busy' }`; a dissolved team is deleted directly.
- **Team names are validated before anything is written.** `team/create` refuses a name that would produce a Windows reserved device name (`CON`, `PRN`, `AUX`, `NUL`, `COM1`–`COM9`, `LPT1`–`LPT9`) with `400` and a clear message; nothing is written to disk. The `devteam_create_team` tool applies the same check and rejects such names too. Names that merely resemble one (for example `console` or `COM10`) are accepted. Existing team ids are unaffected.
- **Deleted teams answer `404`.** Once a team is deleted, `GET chat` and `POST send` for that team id return `404` (`团队不存在：<teamId>`) instead of an empty stream or a silent success. `POST send` to a dissolved team still answers `409`; `GET chat` on a dissolved team stays readable (its read-only archive). The `/send` existence check runs inside the team lock and re-reads the team, so a send racing with a delete is never delivered or recorded against the deleted team.
- **Workspace-scoped file preview.** The `file-preview` route (file content or Git diff) resolves the real path, normalizes case, and rejects anything outside the session workspace with `403` (cross-drive paths included). Large or binary files are reported as truncated / binary rather than streamed. The panel's read-only file-preview drawer uses this route.
- **Local data only.** All state is plain files under `<workspace>/.dev-team/<teamId>/`; a registry of workspaces that have teams is kept in `~/.dsh/dev-team-chat/workspaces.json` so the panel can switch between them. The plugin ships no telemetry and no third-party scripts; model traffic goes through DSH's own providers and credentials, which the plugin never copies into team state.
- **Dissolved teams stay readable.** Dissolving flips the record to a read-only archive: history remains viewable in the panel, but the team accepts no further work. Deleting removes the team directory for good.

## Compatibility

- **Verified host:** DeepSeek Harness **0.4.0-rc.1** on Windows (DSH Desktop / Web GUI). The machine-readable statement is [`compatibility.json`](compatibility.json): `recommendedHost` and the only entry in `supportedHosts` are `0.4.0-rc.1`.
- **Declared, not qualified:** the package manifest declares `dsh >= 0.3.0-rc.1` and Node `^22.19.0 || >=24`. Earlier host versions have not been verified against v1.0 — treat them as unsupported until listed in `compatibility.json`.
- **Sidebar integration:** the panel registers through `dsh-better-sidebar` when that plugin is present, and through DSH's native right sidebar otherwise. Other plugins (including `@nanmicoder/dsh-agent-teams`) can be installed alongside it.
- **Platforms:** verified on Windows only. The code is plain Node ESM with no platform-specific dependencies, but macOS / Linux have not been tested.

## FAQ

**Do I need a brand-new session to create a team?**
No. Any session can become a leader, and it keeps its existing context. Say "建个群" (or describe the team you want) in the session you are already working in.

**I installed the plugin but cannot see the 群聊 tab.**
Make sure **dsh-group-chat** is enabled in Settings → Plugins, restart DSH (the client bundle is assembled when the host starts), then refresh the page. The tab appears in the right sidebar's tab strip; it switches to it automatically only when the current session leads a team and the right sidebar is collapsed.

**I changed `lib/*.js`, how do I reload it?**
Toggle the plugin **off and on** in the plugin manager (a real off → on flip; enabling an already-enabled plugin is a no-op). Changing host-side code does not need a DSH restart. The leader's write lock is re-attached lazily on the next `devteam_*` call — until that call the leader session is briefly unlocked after a reload or restart (see [Known limitations](#known-limitations)).

**I changed `src/client/*` and refreshed — nothing changed.**
Client code is assembled into `lib/client.js` at build time and loaded by the host at startup. Run `node scripts/build-client.mjs`, then **restart DSH** (refreshing the page alone does not rebuild the client graph, and reloading a changed client in place can leave the page blank). If the sources did not change, there is nothing to rebuild.

**Does the leader write code?**
No. Creating a team disables the leader's `edit` / `write` / `apply_patch` tools; the leader reads, verifies and delegates with task briefs. If you really want it to edit files again, dissolve the team (`devteam_dissolve`) or delete it with `team/delete` (with `force: true` if the team is still active) — deleting releases the lock under the same rules as dissolve.

**Can members talk to each other?**
Yes — for execution-level alignment only. A member calls `devteam_peer` with `to` and `content` (up to 4000 characters, counted as Unicode code points — an emoji counts as one), or uses the native `send_message`. `devteam_peer` messages are written to the chat stream as a `peer` entry and shown as a 互聊 (peer chat) bubble. An idle teammate receives it immediately (steered — woken outside its queue); a busy one gets it queued after its current step; an offline or session-less one leaves it in the chat log only. Native `send_message` works too, but is not logged in `chat.jsonl` and is not subject to the length check (see [Known limitations](#known-limitations)). Members cannot assign tasks to each other or change acceptance criteria, boundaries or priority — that stays with the leader and you, and the leader rejects at review anything agreed beyond the task brief. The leader itself cannot call `devteam_peer`; it uses `devteam_ask`.

**A member reported but I want a different model for it.**
Open the member's detail and pick a model (provider / model / reasoning effort). The change is saved and takes effect on the next dispatch; a member with a task in progress is rejected (busy) until its report is reviewed. The panel's **全队对齐模型** form (and the `team/model` route behind it) applies one selection to all idle members and skips busy ones.

**How do I delete a group chat?**
Use the `team/delete` route: `POST /plugins/dev-team-chat/team/delete` with `{ team, force? }` (optional `workspace`). It returns `{ ok, report, deleted }`. A dissolved team is deleted directly: its member child sessions are interrupted and the team directory is removed. An active team that still has unfinished tasks (queued / active / reported) or active members returns `409 { error, code: 'team-busy' }` unless `force: true`; deleting the team (forced or not) releases the leader's write lock under the same rules as dissolve (only when that leader has no other active locked team). In the panel, the toolbar's **删除群聊** button confirms first and offers **强制删除** only after a `409 team-busy`; the route remains available for scripts. After deletion, `GET chat` and `POST send` for that team id return `404`.

**The leader session is closed / the host restarted — is the team lost?**
No. Teams, tasks and chat are on disk. The panel shows whether the leader is online; when the leader is offline, user messages are recorded in the chat stream but not delivered, and member reports stay in the stream until the leader is back. A member that was *pulled* from an already-open session can only receive delivery while that session lives in the host process — if it was closed, `devteam_fire` it and pull it again.

**Why did `curl http://127.0.0.1:<port>/plugins/dev-team-chat/state` return 401?**
By design. Every panel route only accepts same-origin requests coming from the DSH page; there is no public HTTP API.

**How is this different from `agent-teams`?**
`@nanmicoder/dsh-agent-teams` is a full quality pipeline: plan approval, a dependency DAG, review / repair loops, integration gates. dsh-group-chat is chat-first and lighter: one leader, a roster, task briefs, acceptance, and a group chat you work in. It reuses agent-teams' web-route and storage primitives (MIT). Use agent-teams when you want a strict orchestrated pipeline; use dsh-group-chat when you want a team in a chat room. Both can be installed side by side.

**Where is my data? Can I clean it up?**
Everything is under `<workspace>/.dev-team/<teamId>/` (`team.json`, `chat.jsonl`), plus the workspace registry in `~/.dsh/dev-team-chat/workspaces.json`. Dissolve a team to keep it read-only, or delete it with `team/delete` (or by removing its directory) to remove it entirely. `stateDir` (default `.dev-team`) and `maxMembers` (default `8`) are configurable in the plugin's config.

## Under the hood

### Configuration

| Option | Default | Meaning |
|---|---|---|
| `stateDir` | `.dev-team` | State root inside the session workspace: `<workspace>/<stateDir>/<teamId>/`. |
| `maxMembers` | `8` | Maximum number of members in one team (shared by the creation roster, `devteam_hire` and `devteam_pull`). |

### State on disk

```text
<workspace>/.dev-team/<teamId>/
├── team.json     roster, tasks, queues, writeLock, dissolvedAt
└── chat.jsonl    append-only chat stream (system, user, assignment, direct, peer, report, review, leader)
```

A `peer` entry records `{ from, to, kind: 'peer', content }` — who talked to whom and what was said.

### Panel routes

All 18 routes live under `/plugins/dev-team-chat/` and are page-only (same-origin): 6 GET/HEAD routes and 12 POST routes. Successful responses carry `{ ok: true, … }`, failures `{ error }` with 400 / 401 / 403 / 404 / 409 / 503.

| Method | Route | Purpose |
|---|---|---|
| GET | `state` | Team snapshot for the panel: teams, members, tasks, online status, other workspaces. |
| GET | `chat` | Chat stream (tail) of a team; `404` if the team does not exist (deleted teams included). |
| GET | `roles` | Built-in role list for pickers. |
| GET | `sessions` | Live sessions available for "pull a session". |
| POST | `send` | Send a composer message to the leader session (steer). `404` if the team does not exist (deleted), `409` if dissolved; the check, persistence and delivery all run inside the team lock. |
| POST | `member/pull` | Pull an open session into the team. Body `mode`: `'join'` (default, the open session itself joins) or `'fork'` (fork a copy as a new member). |
| POST | `member/model` | Switch a member's provider / model / reasoning effort (next dispatch). |
| POST | `member/hire` | Add a member. |
| POST | `member/fire` | Retire a member. |
| POST | `member/ask` | Direct message / nudge a member. |
| POST | `team/create` | Create a team from the panel. `400` for a Windows reserved device name (`CON`, `PRN`, `AUX`, `NUL`, `COM1`–`COM9`, `LPT1`–`LPT9`); nothing is written. |
| POST | `team/model` | Align the whole team to one model (skip busy members). |
| POST | `team/delete` | Delete a group chat: body `{ team, force? }` (optional `workspace`) → `{ ok, report, deleted }`; `409 { error, code: 'team-busy' }` while an active team still has unfinished tasks or active members and `force !== true`; afterwards `chat` / `send` on that team id return `404`. |
| POST | `task/dispatch` | Dispatch a task. |
| POST | `task/cancel` | Cancel a queued task. |
| POST | `task/review` | Record a review verdict: `accepted` or `revision` (with note). |
| GET/HEAD | `file-preview` | Read-only file content or Git diff, strictly inside the workspace. |
| GET/HEAD | `export` | Markdown war report of a team. |

Notes on `team/delete`:

- **Active team with unfinished work → `409`.** If the team is not dissolved and still has tasks in `queued` / `active` / `reported`, or members that are actively busy, the call is refused with `409` and `code: 'team-busy'` unless `force: true` is passed. A dissolved team, or an active team with nothing pending, is deleted directly.
- **What gets removed.** The team's member child sessions are interrupted (best effort; pulled-in session-as-itself members are not interrupted), then the team directory (`team.json`, `chat.jsonl`) is removed. The target is checked to be inside the workspace state root before deletion (`403` otherwise).
- **Write-lock release.** Deleting a team (forced or not) releases the leader's write lock under the same rules as `devteam_dissolve`: if the leader has no other active team holding a lock, its write tools are restored.
- **After deletion → `404`.** `GET chat` and `POST send` for a deleted team id return `404` with `团队不存在：<teamId>` (previously `chat` answered `200` with an empty stream, and `send` could report success without delivering). A dissolved team still answers `409` on `/send`. The `/send` check runs inside the team lock and re-reads the team, so a send racing with a delete is refused with `404` — never delivered, never recorded in `chat.jsonl`.
- **Panel entry.** The toolbar's **删除群聊** button confirms first and, only on `409 team-busy`, asks a second time before sending `force: true`.

### Project layout

```text
lib/                host side: index.js (routes + config), tools.js (devteam_* tools + panel operations),
                    state.js / storage.js (team state, atomic writes, locks), mailbox.js, member-runtime.js
                    (member tool filter), compat.js, roles.js, persona.js, preview.js, export.js, web-routes.js
lib/client.js       built client bundle (generated from src/client/)
src/client/         panel UI source: runtime, constants, appearance, chatModel, panelModel, api, hooks,
                    components/, entry
roles/              nine role personas (Markdown) + roles/README.md
leader-protocol.md  the leader protocol injected into sessions as a system-prompt section
scripts/            build-client.mjs (zero-dependency bundler), verify-backend.mjs (backend self-tests),
                    verify-http.mjs (HTTP smoke probe for the 18 registered routes)
compatibility.json  verified host matrix
```

### Development & verification

```sh
node scripts/build-client.mjs              # rebuild lib/client.js from src/client/
node scripts/verify-backend.mjs            # backend self-tests — 85 checks, 85/85 pass (2026-12-30, v1.0 final)
node scripts/verify-http.mjs [baseUrl]     # HTTP smoke probe against a running host — 18 routes, 40 probes (live 2026-12-30: PASS 40 / FAIL 0)
node scripts/verify-http.mjs --self-test   # validate the probe against a built-in mock (16/16)
node scripts/verify-http.mjs --with-backend  # run the backend suite first, then the HTTP probe
```

- **Backend self-tests.** `verify-backend.mjs` currently runs 85 checks, all passing (2026-12-30, v1.0 final; run `node scripts/verify-backend.mjs` to reproduce). It includes member direct chat (`devteam_peer`), group deletion (`team/delete`), write-lock close-out cases, and section ⑰ — the second-round audit regressions: member denial of `subagent_fork`, cancel-interrupt of a renewed session, the canonical-id write-lock key, `/send` racing a concurrent delete, Windows reserved device names, and Unicode code-point counting for peer chat.
- **HTTP smoke probe.** `verify-http.mjs` sends real requests to a running host and checks that all 18 `/plugins/dev-team-chat/*` routes reject unauthenticated callers (`401`, or `403` where the host answers that way), unknown paths return `404`, and invalid methods are refused. Exit codes: `0` all probes pass, `1` an assertion failed, `2` cannot connect / usage error. `--self-test` needs no host: against a built-in mock, the healthy scenario passes 40/40 probes, a single leaking probe fails with exit code `1`, and a silent host exits with code `2` (16/16 self-test assertions).

## Credits & License

[MIT](LICENSE) © 2026 the dsh-group-chat contributors.

dsh-group-chat ports its base primitives from [`@nanmicoder/dsh-agent-teams`](https://github.com/NanmiCoder/dsh-agent-teams) by 程序员阿江 (Relakkes), also MIT: `lib/web-routes.js` is reused verbatim and `lib/storage.js` is adapted from its `lib/state.js` primitives (atomic writes, locks, zero-byte isolation, Unicode-safe keys). The original copyright notice is kept in [LICENSE](LICENSE) alongside this project's.

---

## Community & Support

- **Say hi on WeChat** — scan to add me. Happy to talk about DSH, multi-agent collaboration, or anything AI engineering.
- **Found it useful? Buy me a coffee** — if this plugin helps you, consider a tip via WeChat Pay. Your support keeps the project maintained and improving.

<table>
  <tr>
    <td align="center" width="50%"><b>WeChat friend · Say hi</b><br><img src="assets/readme/wechat-friend.jpg" width="260" alt="Author's WeChat friend QR code"></td>
    <td align="center" width="50%"><b>WeChat Pay · Support</b><br><img src="assets/readme/wechat-pay.jpg" width="260" alt="WeChat Pay QR code"></td>
  </tr>
</table>