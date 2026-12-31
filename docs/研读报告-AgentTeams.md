# @nanmicoder/dsh-agent-teams 0.1.34 机制研读报告

> 研读日期 2026-12-29（子智能体 teams-study 产出，主会话归档）。
> 源码根：`%USERPROFILE%\.dsh\profiles\desktop\node_modules\@nanmicoder\dsh-agent-teams`（下文 `<ROOT>`）。
> 版本 0.1.34，推荐宿主 0.2.2-rc.5（release-notes 声明已支持 0.3.0-rc.1 预览）。许可证 MIT。

## A. 架构总览

**结论：host 端经 `webServer` 注册 HTTP 路由（鉴权默认 required），client 端是挂在多个 UI slot 上的 bundle；状态全部落盘，UI 靠 ETag 轮询刷新，面板几何走 localStorage + CSS 变量位移。**

- host 入口 `<ROOT>\lib\index.js:40` `const WEB_SERVER_KEYS = ['webServer', 'httpServer']`；路由由 `authenticatedWebRoutes` 包装注册，`<ROOT>\lib\web-routes.js:130-152`：先验 Cordis 鉴权被拒返回 `{rejection}`；未注入 `'connection.authentication'` 时 fail-closed 返回 503。响应统一 `writeJsonWithEtag`（If-None-Match 304）。
- client 入口 `<ROOT>\lib\client\index.js:14` `inject` = `['uiConversation','slots','sessions','locale','modelDirectories','layout']`；slot 注册：`sidebarRightTabs` + `sidebar.right.pane.tab`（WorkspaceActivity）、`conversation.session.header.actions`（TeamChatEntry, order 50）、`conversation.chat.turnTail`（order 50）、`shell.overlay`（order 80）、`main`（TeamConsole + ConsoleReturnButton order 51）、`conversation.chat.commandview`（HiddenAgentTeamsCommand 渲染 null——“宿主命令只是斜杠菜单准入面，输入重放为可见 user 消息”）、`conversation.chat.node`（AgentTeamsCard）。可选域用 `ctx.inject(["sidebarRight","sidebarRightTabs"], fn)` 并返回 dispose；宿主太老时退化为 `installLegacyStyles` 插 `<style data-plugin>`（client.js:7960-7976）。
- 面板几何 `<ROOT>\lib\client\panel-geometry.js`：`PANEL_LAYOUT_STORAGE_KEY="dsh-agent-teams:activity-panel:v1"`，默认 `{mode:"docked",x:0,y:64,width:388,height:640,heightMode:"auto"}`；compact（视口≤960 全屏内嵌）/docked（贴主列右缘、y 钳 ≥64）/floating 三态；docked 时把 `--agent-teams-panel-shift` 设为 `${width+32}px` 写到 `documentElement` 让主对话列让位。
- 更新机制：无 websocket，轮询 `/state` + ETag：`ACTIVITY_POLL_MS = 1e3`（热）/idle 5s 探测（client.js:568,658）。

## B. 成员机制

**结论：member = 队长会话的 continuable 子会话（`ctx.subagents` spawn），复用靠 steer/排队，中断不销毁会话，移除只拉黑续聊；成员对话是各自独立的子 session 日志，团队簿记全部落盘 `<workspace>/.agent-teams/<teamId>/`。**

- spawn：`<ROOT>\lib\members.js:1015-1095` `spawnMember`。`const provider = ctx.subagents.getProvider(config.provider)`；验 `supportsContinuableMembers(provider)`、persona/toolFilter 能力。启动（:1059-1084）：
  ```js
  startMember(ctx.subagents, {
      provider,
      label: `${MEMBER_LABEL_PREFIX}${team.id}:${member.name}`,
      request: { prompt, parent: captain, persona: memberPersona(team, member, stateDir, executionPrompt),
                 toolFilter, agentOptions: { provider, model, reasoningEffort?ReasoningEffortId } },
      signal,
  })
  ```
  `:1086` `member.id = start.childId` —— 成员身份就是子会话 id。label 前缀 `agent-teams:` 供宿主会话列表识别。
- 复用续聊：`deliverToMember`（members.js:1113）—— steer 走 `steerMemberPrompt`（单独唤醒暂停成员），否则 `queueMemberPrompt` 排进该成员下轮 FIFO。
- 中断/移除：`interruptMember`（:1134）`ctx.subagents.interrupt(brandedSessionId(childId), { kind: 'ancestor', agent: captain })`；`installRetiredMemberGuard`（:1154）—— interrupt 故意保留 continuable session，移除成员 = 写 `retired-members.json` 黑名单，投递前拒绝 cold-resume，但 catalog 行保留以便读历史 transcript。
- 数据存放：`<ROOT>\lib\state.js:4-7`："State lives on disk under `<workspace>/<stateDir>/<teamId>/`：team.json … inbox/<agentKey>.jsonl one JSONL mailbox per agent"。成员对话本体是子 session 日志（宿主可 `dsh-resource://subagentchat/session/<childId>?parent=<parentId>&mode=continuable` 打开，client/index.js:58）。`stateDir` 默认 `'.agent-teams'`。

## C. 每成员模型配置

**结论：成员模型 = 档案显式 > 队长当前路由 > 配置默认；运行中切换走工具或 `/member-model` 路由，写回 `team.json` 成员 route（持久）；队长切模型只是 session 级。**

- 档案 schema：`<ROOT>\lib\profiles.js:20` `MEMBER_KEYS = ['name','role','provider','model','reasoning_effort','executionPrompt','fallback','tool_policy']`；`:326-328` provider 给了而 model 没给抛错；`fallback` = `{provider,model}`，主路由失败（FALLBACK_FAILURE_CODES，members.js:101）时切换。
- 解析顺序：`<ROOT>\lib\members.js:55` `composeMemberRoute(request, captain)`；凭据由 `resolveMemberLlmSelection(ctx, captain, request, signal)`（members.js:405）解析。
- UI 切换：计划态 StagedModelPicker（client.js:2793-2843）；运行态 RuntimeControls 暂停弹窗分「队长/成员」两组（client.js:1307 `postControlJson(ACTIVITY_MEMBER_MODEL_URL, ...)`），候选来自 `/plugins/dsh-agent-teams/models`（host 端 `listHostModelCatalog`，members.js:1623，聚合宿主 modelDirectories）。
- 写到哪：POST `/member-model` → `resolveModelSwitchTarget` → 写 `team.json` 成员 route（持久，冷恢复后生效，state.js:362）；队长切换 session-only。

## D. 群聊信息流

**结论：消息按收件人写各自 `inbox/<agentKey>.jsonl`（队长信箱=汇报+派单汇聚点），快照汇总成 feed，前端按 assignments/direct/reports/system 过滤渲染，增量靠 ETag 轮询 + 按 id 去重。**

- 产生与存储：`createMessage/appendMailbox`（`<ROOT>\lib\mailbox.js`）按 `to` 写 inbox JSONL（state.js:6）。消息 `{from,to,content,ts,taskId,sourceTaskId,read(readAt)}`。
- UI：`<ROOT>\lib\client.js:2085` `CommunicationFeed({ messages, onFocusTask, t })`；`PAGE_SIZE=40`；过滤器 all/assignments(派单)/direct(成员↔成员)/reports(汇报)/system；`messages = [...feedById.values()].sort(...)` 按 id 去重、重复折 `×{count}`。渲染行 `data-dir` 区分方向。
- 增量：轮询 `/state` + ETag 304；每成员未读数入 snapshot，供花名册角标。

## E. MemberInspector

**结论：点开成员 = 只读/可操作详情卡：模型路由（初始+切换+fallback）、token/上下文/耗时遥测、重试与错误、名下任务（可改派）、该成员相关消息 + 直接指导表单、压缩按钮；数据来自 `/state` 快照内嵌 `readSessionTelemetry`，无逐 token 实时流（1s 轮询近似实时）。**

- 组件签名：`<ROOT>\lib\client.js:1713` `function MemberInspector({ team, member, readOnly, historic, onClose, onNavigate, onOpenSidePane, onRefresh, t })`。
- 数据：host 对每成员跑 `readSessionTelemetry(ctx, member.id, { allowCold })`（state.js:86-94）；token 统计 `totalTokensOf`（client.js:887，含 uncachedInput/output/cacheRead）。完整逐条思考/工具调用经 `onNavigate` 用 `dsh-resource://subagentchat/session/<childId>?parent=<parentId>&mode=continuable` 在侧栏打开原始 transcript。
- 操作：compact → `:1741` `postMemberAction(ACTIVITY_COMPACT_URL, ...)`；改派 → `:1760` REASSIGN；直接指导（暂停成员会被单独唤醒）→ `:1781` MESSAGE。

## F. 状态与持久化

**结论：全部状态 = `<workspace>/.agent-teams/<teamId>/team.json` + 信箱 JSONL，原子写 + 断电零字节检测 + 运行时属主记录；宿主重启后团队一律保持暂停（防静默消耗），用户在 UI 显式恢复。**

- 写盘 `writeTeam`（state.js:388）在 `withTeamLock` 内执行；`atomicWriteText`（state.js:747）temp+fsync+rename，Windows EPERM 重试 3 次（50ms 间隔，RETRYABLE_RENAME_CODES = EPERM/EACCES/EBUSY/EEXIST/ENOTEMPTY）后降级直写，最终 AggregateError。
- 崩溃防护：`isZeroFilledContent`（state.js:36-46）+ `quarantineZeroFilledTeamFile`（:56，改名 `team.json.zero-filled-<ts>`）。
- 重启恢复：每进程 `PROCESS_RUNTIME_OWNER_ID = randomUUID()`（state.js:30）；重启后 ownerId 变化 → 中途团队判为被打断，UI 显示 `runtime.restartedNotice`（“服务已重启，团队保持暂停状态以防静默消耗”）。快照每次轮询从 team.json+信箱+遥测+活跃 agent 注册表现算，无独立快照文件。

## G. 调度与质量门（简要）

- scheduler：`withTeamLock` 串行化；扫 pending，依赖全部 completed 且指派成员无活跃任务 → 派发；`reassign_task` 先撤销旧 attempt 再转移。
- quality-gates：`QUALITY_KINDS=['requirements','implementation','verification','review','repair','integration']`；`DEFAULT_REVIEW_POLICY={requirementsMinRounds:1,requirementsMaxRounds:4,codeMaxRounds:3,maxRepairAttempts:2}`；quality 类必须 objective+acceptance，WRITE 类必须 inScope+verify，review 必须挂 reviewedTaskId 且指派者≠实现者；失败自动生成 repair-round-N + review-round-N；verdict 绑内容指纹 sha256（`MTIME_TOLERANCE_MS=1`，L1096）防旧批准挪用。
- **dev-team-chat 不搬回合制合同门**（用户要轻流程：任务书+leader验收+用户审批），但保留内容指纹思想给审计角色。

## H. 值得抄的设计点 与 坑/教训

**值得抄：**
1. 单源真相=两个落盘文件：team.json（原子写+锁）+ 每人一个 inbox/*.jsonl（state.js:4-7）。
2. 事件卡片复用宿主会话流：每个团队状态变化往队长 session 追加事件（events.js 头注），AgentTeamsCard 折叠到宿主 tool call/result 节点（client.js L6112-6280）——卡片随会话持久。
3. ETag 轮询代替 websocket：1s/5s 自适应（client.js:568,658）。
4. workspace 相对路径审计：`normalizeWorkspacePath` 拒 `~`/盘符/绝对/`..`（quality-gates.js:80），默认排除 `.git/.dsh/.agent-teams/.env*/secrets/id_rsa*`；out_of_scope 故意赢过 in_scope（L147）。
5. 内容绑定 verdict（sha256+attempt）防旧批准挪用（L1049/L1172）。
6. 从 findings 自动派生 repair 合同（L491/L717）。
7. Unicode 安全团队 key（client.js:6134，issue #203 教训：ASCII-only 把所有中文名折成同一 key）。
8. 可选服务域注入 + dispose（client/index.js:89-122）：老宿主降级、HMR/停用自动拆全部 UI 贡献。
9. 路由注销进 `ctx.effect` 清理（api-cost-widget duplicate route 坑的正规解法）。
10. 面板几何三态 + CSS 变量让位（panel-geometry.js + client.js:3927）。
11. locale 以 zh 为 key 源，en 校验齐套（client.js:7586）。
12. 宽松 toolFilter 重试：`startMemberWithLenientFilter`（members.js:1056）宿主拒绝的 filter 逐项放宽重试。

**坑/教训：**
1. provider 注册时序：members.js:1016-1025 “provider registration is a sibling plugin's effect and may settle after this plugin mounts. Fail loud at first use”。
2. 宿主深度预算默认 1：子会话不能再 spawn 子会话；只发 advisory warn 不拒（members.js:1037-1049）。
3. interrupt 不销毁会话、无定向 forget → 只能黑名单挡续聊（members.js:1142-1153）。
4. 断电零字节文件要检测+隔离，不能直接 parse 崩（state.js:36-68）。
5. Cordis inject 纪律：读 `connection.authentication` 前必须 inject；守卫 fail-closed（web-routes.js:130-152）。
6. 团队 id 跨 workspace 不唯一：UI key 用 `JSON.stringify([workspace, captainSessionId, teamId])`。
7. 宿主重启禁止静默续跑：ownerId/epoch + 暂停通知（state.js:70-78）。
8. 隔离 iframe 丢样式（#391）；v0.1.33 起 `.porcelainScope` 严格隔离、零宿主 `--dsw-*` 覆盖——UI 必须自带样式边界。
9. spawn/fork provider 漂移（#388）：对 provider 印章的假设要加能力检查。
10. 生成工单别写 file:line：`stripLineAnchors`（quality-gates.js:677）行号锚会漂移。
11. 宿主太老全新安装可能启动失败：engines 要声明清楚。

## 对 dev-team-chat 的落建议

1. **花名册侧栏**：照抄 `sidebarRightTabs` 可选域注册模式建侧栏 tab；成员行数据用 `/state` 快照 `members[].activity/status/currentTask/unread/telemetry`；派单角标=信箱未读数。要换的：布局改常驻侧栏列表，不要拖拽几何，固定列宽。
2. **成员详情页**：复用 MemberInspector 数据面（readSessionTelemetry + transcript 跳转），加“该成员全部消息”过滤器（feedById 按 from/to 过滤）。思考/工具细节不重放，链 transcript。
3. **群聊气泡**：数据层零改动——信箱消息已带 from/to/kind，四类气泡 = assignments/reports/direct/system；渲染改左右对齐气泡 + 发送者头像/名字；system 降级为时间线分隔条防刷屏。
4. **每成员模型下拉**：后端照抄 `/models`（listHostModelCatalog）+ POST `/member-model`（写 team.json，持久）；前端放花名册/详情页常驻；保留“队长 session-only、成员持久写盘”语义；与官方 teams 插件并存时保留冲突提示（plan.conflict.banner 先例）。
