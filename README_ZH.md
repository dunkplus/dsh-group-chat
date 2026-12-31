# dsh-group-chat

<div align="center">

**把任意 DeepSeek Harness 会话变成一支群聊式开发团队。**

[简体中文](README_ZH.md) · [English](README.md)

![dsh-group-chat —— DeepSeek Harness 中的群聊面板：角色花名册、KPI 指挥台与结构化汇报卡](assets/readme/hero.png)

[![License: MIT](https://img.shields.io/badge/license-MIT-3DA639?style=flat-square)](LICENSE)
[![DSH host: 0.4.0-rc.1](https://img.shields.io/badge/DSH%20host-0.4.0--rc.1-4C6EF5?style=flat-square)](compatibility.json)
![Status: v1.0 已交付](https://img.shields.io/badge/status-v1.0%20released-2F9E44?style=flat-square)
[![Roles: 9](https://img.shields.io/badge/roles-9-0CA678?style=flat-square)](#角色)
[![Themes: 4](https://img.shields.io/badge/themes-4-F08C00?style=flat-square)](#主题)
[![Tools: 12](https://img.shields.io/badge/tools-12-4C6EF5?style=flat-square)](#工具)

</div>

> **状态 —— v1.0 已交付。** v1.0 的五个包（A–E）全部完成。面板提供**四个视图**——群聊、Live Studio（实时研发办公室）、任务看板、战报复盘——并已上线行内验收、文件预览 / Git Diff 抽屉、透视叠层待审卡、可视化操作表单、超时催办、离开摘要、群聊删除入口，以及「本体入团 / 复制入团」两种拉人方式。后端：12 个 `devteam_*` 工具与 18 条面板路由；**85/85** 后端自测与 **40/40** 未鉴权 HTTP 冒烟探针在运行中的宿主上全部通过（2026-12-30）。详见 [v1.0 能力清单](#v10-能力清单)。

## 这是什么？

**dsh-group-chat** 是 **DeepSeek Harness（DSH）** 的插件：把任意 DSH 会话变成一支多角色开发团队的 **leader（队长）**，并给这支团队一块**群聊面板**作为工作台。

你始终只需要对 leader 说话。leader 把你的需求拆成任务书，派给合适的角色（前端、后端、测试、审计、文档……），验收成员交回来的结果，并在群聊里向你汇报。每个成员都是真实的 DSH 会话，带角色人设、各自的模型和各自的队列：派给忙碌成员的任务按先来先到（FIFO，first in first out）排队等待，当前汇报被验收通过后自动放行队首的下一单。成员之间也可以直接对话做执行层协调——`devteam_peer` 消息会以「互聊」气泡出现在同一条聊天流里；派单权仍然只属于 leader。

| | |
|---|---|
| **Leader（队长）** | 任意 DSH 会话——你照常和它说话；它负责规划、派单、验收与汇报。 |
| **成员** | 可持续续聊的 DSH 会话（每个角色一个），或拉入团队的已打开会话——可以是**本体入团**（`mode: 'join'`，默认，不复制历史），也可以是**复制入团**（`mode: 'fork'`，fork 成新成员）。 |
| **面板** | 右侧栏的**群聊**页签，含四个视图：群聊、Live Studio、任务看板、战报复盘。 |
| **状态** | `<workspace>/.dev-team/<teamId>/` —— `team.json` + `chat.jsonl`。 |
| **宿主** | DeepSeek Harness 0.4.0-rc.1（已实测——见[兼容性](#兼容性)）。 |

## 为什么选 dsh-group-chat？

内置子智能体会把规划和执行混在同一段对话里，主智能体常常最后自己动手干活。dsh-group-chat 把两者分开：

- **只领导、不动手的 leader。** 建群时 leader 会话的 `edit`、`write`、`apply_patch` 会被禁用——即**写锁**（write lock）。此后 leader 想改任何一个文件，唯一的途径就是写任务书并派单。写锁在团队解散时释放，或在 `team/delete` 把团队删除时释放（无论是否强删，均按与解散相同的规则）。
- **看得见、聊得上的团队。** 派单、汇报、验收、直聊、公告、成员互聊，全部汇成右侧栏里一条连续的聊天流，而不是散落在各自的对话记录里。
- **成员是会话，不是函数调用。** 每个成员都是可持续续聊的 DSH 会话，有角色人设、可按成员切换的模型和持久队列。你也可以把已打开的会话以**本体**拉进团队（不复制历史、不分叉），或以 **fork 副本**拉进团队（复制成独立的新成员会话）。
- **成员之间协调，不必事事经过你。** 成员可以用 `devteam_peer` 直接找队友对齐接口字段、契约、错误码、数据格式、时序或测试数据（原生 `send_message` 也能到达队友，但只有 `devteam_peer` 会记入群聊日志）。不允许互派任务、改动验收结论——那些仍归 leader 和你。
- **FIFO 排队，验收自动放行。** `devteam_dispatch` 一律入队。空闲成员立即开工；忙碌成员按顺序处理自己的队列；`accepted` 的验收会自动派发队首的下一单。
- **设计上保持轻量。** 没有计划审批仪式、没有依赖 DAG（有向无环图）、没有强制质量门。任务书 → 汇报 → 通过或打回。想要完整带门的流水线，请用 [`@nanmicoder/dsh-agent-teams`](https://github.com/NanmiCoder/dsh-agent-teams)——dsh-group-chat 是它的轻量、群聊优先的姊妹项目，并在 MIT 许可下复用了它的 Web 路由与存储原语。

## 功能特性

### 群聊工作区

- **一个页签，四个视图。** **群聊**、**Live Studio（实时研发办公室）**、**任务看板**、**战报复盘**共用一条工具栏，并在浏览器里记住上次停留的视图。
- **群聊。** 跨工作区且跟随当前会话的团队选择器、leader 在线/离线指示、可收起的 KPI 指挥台（任务进度环、活跃成员、待验收、队列深度）、待审叠卡、带九个矢量角色头像与状态光环的花名册条（`active` 脉冲、`reported` 呼吸环、`queued` 虚线环、空闲静默环；被拉入的成员带 🔗 徽章）、结构化汇报卡、实时工作条、按类型 / 成员 / 任务筛选、关键词高亮搜索、`@` 提及补全、可切换成员模型的成员详情、简化的拉人会话弹窗、删除群聊入口与四套主题。
- **行内验收。** 汇报卡（以及待审叠卡）上有 **通过** 与 **打回** 按钮。打回必须填写意见，意见会作为返工指令投递；两个动作与 leader 的 `devteam_review` 路由走同一套校验与状态机。通过后自动放行该成员队列里的下一单。
- **待审叠卡。** 待验收的汇报以透视叠层卡片停在聊天流上方（`待你拍板 · N 项`）：**‹ / ›** 切换待审汇报，**展开详情 / 收起详情** 展开完整汇报，**定位到汇报** 跳到聊天流中的对应卡片。待审叠卡支持键盘快捷键（仅在群聊视图、叠卡可见且有待审汇报、没有弹窗或浮层打开、焦点不在 input / textarea / select 或可编辑区域、输入法组合进行中、未按住 Ctrl / Meta / Alt 时生效）：**J** / **K** 切换下一份 / 上一份待审汇报（与 ‹ / › 共用循环顺序，`N/M` 序号同步；只有一份待审时不动作），**A** 通过当前展示的待审汇报（复用 **通过** 按钮的锁与校验；返工草稿编辑中不动作，也不覆盖草稿），**R** 展开并聚焦当前汇报的 **返工意见（必填）** 输入框（打回仍必须填写非空意见）。长按只对 J/K 重复翻页。
- **文件预览与 Git Diff 抽屉。** 点击汇报卡上的改动文件芯片（或消息里的文件路径）打开只读抽屉，查看文件内容或它在工作区里的 Git diff；敏感文件与越出工作区的路径会被拒绝。
- **实时工作条与超时催办。** 作业中的任务列在聊天流末尾，已耗时逐秒更新；排队任务折叠在「N 项排队中」下。作业超过 **20 分钟**仍无进展时显示「已作业 N 分钟，可能卡住」，并提供 **催办** 按钮（打开已预填该任务负责人与催办文案的直聊表单）。作业中与排队中的任务都可以 **撤单**。
- **离开摘要。** 离开 **5 分钟及以上**后回到面板，若期间有新汇报或待审项，会显示「你离开期间：N 条新汇报 / M 个待审」，可折叠展开，不打断操作。
- **可视化操作表单。** 面板表单覆盖 **新建群聊**（名称、描述、可选的预置角色成员；当前会话成为 leader）、**造人**（成员名、角色、可选模型）、**＋ 新任务**（派单）、**撤单**（可填原因）、**全队对齐模型**（同一模型应用到所有空闲成员，作业中成员跳过）、**催办 / 直聊**（ask），以及 **退休成员**（退休）。成员详情可单独切换模型，也可打开雇人 / 直聊表单；对未解散群聊中的 `active` 在册成员，成员详情还提供 **退休成员** 按钮：确认弹窗显示成员名，警示操作不可撤销、进行中任务会自动取消、排队任务保留待改派，可填可选原因，确认后提交 `POST member/fire`（`{ name, reason? }`）；成功时显示后端 report 并刷新状态与聊天流，失败则在弹窗内显示错误。leader 仍可用 `devteam_fire` 退休成员。
- **群聊删除入口。** 工具栏的 **删除群聊** 按钮先弹确认框（提示会永久移除本群聊的任务和聊天记录）。只有服务端明确返回 `409` 且 `code: 'team-busy'` 时，才进入第二次确认并提供 **强制删除**（`force: true`）；面板不会自动重发请求。删除会按与解散相同的规则释放 leader 的写锁。
- **拉入会话：本体或复制。** **＋ 拉入会话** 弹窗只有一个已打开会话的下拉框、一组单选（**挪用会话本体** `mode: 'join'`，默认，不复制历史；**复制进来** `mode: 'fork'`，fork 一份副本作为新成员）和一个 **添加** 按钮。成员名默认取会话标题，角色默认「通用协作者」。
- **Live Studio（实时研发办公室）。** 实时的「研发办公室」：成员与 leader 的动态矢量工位、六态工位动画、从 leader 连向作业中或待验收工位的飞线光束，以及今日时间轴回放（播放、暂停、跳转）。已归档团队显示为只读快照。
- **任务看板。** 四条任务泳道——待派 / 排队、作业中、待验收、完成——外加按任务推导的 SVG（可缩放矢量图形）接力流图。点击卡片查看只读详情；已撤单任务以灰色留在「完成」泳道。
- **战报复盘。** 包含概览指标、成员战绩与任务明细，以及 **导出战报（Markdown）** 按钮，下载 `GET /export` 生成的 Markdown。
- **音效与彩带。** 验收通过和新建团队时触发短促的庆祝效果（音效 / 彩带），默认开启。工具栏的音效/彩带开关会持久化在浏览器里；系统开启「减少动态效果」时自动静音且不显示彩带；效果层不截获点击。
- **成员互聊。** 每条 `devteam_peer` 消息都会写入聊天日志并显示为「互聊」气泡；原生 `send_message` 也能到达，但不记入日志（见[已知边界](#已知边界)）。
- **结构化汇报卡。** 每次 `devteam_report` 都渲染成一张卡片：逐条验收对照清单、改动文件列表、高亮的上下游影响条和风险提示块（解析失败时回退为普通气泡）。
- **团队选择跟随当前会话。** 当前会话是某活跃团队的队长时，面板自动选中该团队；当前会话没有活跃团队时保持上一个选择；手动选择也会被记住。

### 团队如何运转

- **Leader 写锁。** 建群时，leader 会话的 `edit`、`write`、`apply_patch` 工具被禁用。leader 保留读、搜、shell 工具用于验证，但任何改动都必须通过成员的任务书完成。写锁会持久化（`team.json` 里的 `writeLock`）。宿主重启或插件重载后，写锁是**懒挂**的——在 leader 下一次调用 `devteam_*` 工具时才重新挂上，因此从重启到首次调用之间存在一个短暂的无锁窗口（见[已知边界](#已知边界)）。写锁以会话的规范 id（canonical id）为键，续命后的会话不会出现两把锁。释放途径是 `devteam_dissolve`，或用 `team/delete` 把团队整个删除（无论是否强删，均按与解散相同的规则释放）。
- **成员是可持续续聊的 DSH 会话。** 成员的子会话在首次派单时才惰性创建（只是雇人不会创建），从 `roles/*.md` 获得角色人设，并在下一个任务时恢复续聊。成员能看到 `devteam_report` 与 `devteam_peer` 以及通用工具（包括原生的 `send_message` 与 `list_agents`，仅用于同队协调）。十个 leader 工具与两个委派工具——`subagent`（子智能体）与 `subagent_fork`（分叉子会话）——都会被过滤掉，因此成员无法派单、验收，也无法再生成子智能体或分叉会话（既不能新建子代理，也不能 fork）。
- **成员可以互相直聊——仅限执行层。** `devteam_peer` 接受 `{ to, content }`（`to` 为队友名；`content` 上限 4000 字符，按 Unicode 码点计数——一个 emoji 算 1 个字符）。团队必须处于活跃状态，`to` 必须是尚未移除、也不是发送者本人的队友。消息先以 `{ from, to, kind: 'peer', content }` 写入 `chat.jsonl`，然后再投递：空闲队友立即收到（以 steer 方式直接唤醒，不经过任务队列）；忙碌队友在当前步骤结束后收到；离线或无会话的队友只在群聊日志里留档。原生 `send_message` 同样可用——先用 `list_agents` 找到队友（名称为 `agent-N`，描述为 `dev-team:<teamId>:<member>`）——但它不经过 `chat.jsonl`，也不受 4000 字符校验约束（见[已知边界](#已知边界)）。允许的话题仅限执行层：接口字段、契约、错误码、数据格式、时序、组件归属、测试数据。成员不得互派任务，也不得改动验收标准、边界或优先级：遇到这类请求，回一句「这要队长定」并写进 `devteam_report`；同一话题两轮仍无结论就停手上报。结论必须写进 `devteam_report`，互聊永远不能替代正式汇报与验收。`devteam_peer` 仅限成员使用：leader 联系成员用 `devteam_ask`。
- **拉入会话：本体或复制。** `devteam_pull`（`mode: 'join'`，默认）或面板的 **＋ 拉人会话** 把已打开的 DSH 会话编为团队成员*而不复制、不分叉它的历史*：那个会话继续做它自己的工作，同时在同一段对话里接收团队任务书；成员标记为「本体」（头像带 🔗 徽章）。`mode: 'fork'` 则复制成新的成员会话。源会话必须在当前宿主进程里处于打开状态。
- **会话续命有兜底。** 如果成员的会话以新 id 续命，`canonicalSessionId` 会把它映射回成员记录，成员下一次汇报还会自愈保存的 id——队列与历史都不受影响。
- **FIFO 队列与自动放行。** 每个成员一条队列。`devteam_dispatch` 一律入队；只有空闲成员会被立即启动。`devteam_review` 为 `accepted` 时放行下一单；`revision` 则把任务连同你的批注退回给成员。
- **直聊与催办。** `devteam_ask` 发一条消息而不创建任务：对正在作业的成员是任务中的实时指引（steer），对空闲成员则将其唤醒。每条消息都会作为直聊气泡记录在群聊里。面板入口包括成员详情的 **催办 / 直聊** 按钮，以及工作条上卡住任务的 **催办** 按钮。
- **一切落盘。** 花名册、任务、队列和完整聊天流（含 `devteam_peer` 消息）都在 `<workspace>/.dev-team/<teamId>/`，所以刷新页面、切换会话或重启宿主都不会丢团队。

## v1.0 能力清单

以下能力均已在 **v1.0 交付**。三张截图均为**插件面板局部 · 原生像素 1:1 截图**（点击可放大查看细节）。

| 能力 | 状态 | 带来什么 |
|---|---|---|
| **A · 群聊核心** | 已交付 | Leader / 成员会话、九个角色人设、任务书、FIFO 队列、验收、群聊流、结构化汇报卡、四套主题、筛选/搜索、`@` 提及、成员模型切换。 |
| **B · 面板体验** | 已交付 | 角色头像与状态光环、可收起 KPI 指挥台、待审叠卡、实时工作条、成员/任务筛选、关键词搜索、`@` 补全、成员详情。 |
| **C · 群聊操作** | 已交付 | 行内通过 / 打回、文件预览与 Git Diff 抽屉、超时催办、离开摘要、可视化操作表单（新建群聊、雇人、退休、派单、撤单、全队对齐模型、催办直聊）、带确认框且仅在 `409 team-busy` 时二次确认的删除入口、团队选择跟随当前会话。 |
| **D · Live Studio、任务看板与接力流** | 已交付 | 实时研发办公室（矢量工位、六态动画、飞线光束、今日时间轴回放）、四泳道任务看板、SVG 接力流图。 |
| **E · 战报复盘** | 已交付 | 回溯复盘视图与 Markdown 导出（`GET /export`）；音效/彩带庆祝效果，开关持久化并支持「减少动态效果」自动降级。 |
| **拉入会话：本体或复制** | 已交付 | `devteam_pull` 与 `POST member/pull` 支持 `mode: 'join'`（默认）与 `'fork'`；面板弹窗两种都提供，默认本体。 |

![dsh-group-chat v1.0 展示（三视图并排）：Live Studio 实时工位、带接力流图的四泳道任务看板与战报复盘](assets/readme/showcase-views.png)

![dsh-group-chat v1.0 展示：待审汇报上的行内通过/打回验收与改动文件预览抽屉](assets/readme/showcase-review.png)

## 已知边界

以下是当前 v1.0 代码的边界。列在这里是为了让你清楚这些护栏覆盖什么、不覆盖什么。

- **原生 `send_message` 不进群聊日志。** 成员可以用 DSH 原生的 `send_message` 直接联系 leader 或同一委派树里的其他成员。这些消息不会写入 `chat.jsonl`，不会显示在面板里，也不受 `devteam_peer` 的 4000 字符上限约束。只有 `devteam_peer` 的消息才会成为「互聊」气泡并可审计——需要留痕的协调请用 `devteam_peer`。
- **`devteam_peer` 能唤醒空闲队友，且没有频率限制。** 空闲成员收到 `devteam_peer` 消息时会被直接 steer 唤醒（在任务队列之外）；忙碌成员则排队。跨团队不可行（收件人必须是发送者所在团队的成员），但互聊消息没有发送频率限制。「仅限执行层对齐」是靠 leader 验收落实的协议规则，不是配额。
- **Leader 写锁是懒挂的。** 写锁会落盘（`team.json` 里的 `writeLock: true`），在建队时、或 DSH 重启 / 插件重载后 leader 首次调用 `devteam_*` 工具时重新挂上。从重启 / 重载到那次调用之间，存在一个短暂窗口：此时 leader 会话的写工具尚未被禁用。写锁条目以会话的规范 id（canonical id）为键，因此续命后的会话不会重复挂锁。
- **协议规则不是沙箱。** 成员互聊「仅限执行层对齐」，以及成员只通过 `devteam_report` 汇报的规则，靠的是 leader 协议、leader 验收和角色人设——不是技术沙箱。技术护栏是工具过滤（成员没有 leader 工具，也没有 `subagent` / `subagent_fork`）和写锁。

## 安装

**环境要求**

- DeepSeek Harness **0.4.0-rc.1**（唯一实测宿主；见[兼容性](#兼容性)）
- DSH Desktop 或 DSH Web —— 面板是右侧栏的一个页签

### 从 GitHub 安装（推荐）

```sh
# 把 "desktop" 换成要安装到的 DSH 档案
dsh plugin --profile desktop add github:dunkplus/dsh-group-chat
```

`dsh` CLI 把安装交给 pnpm 完成，所以 `PATH` 上必须有 `pnpm`。

在 DSH Desktop 里也可以走 **设置 → 插件 → 添加插件**，填 `github:dunkplus/dsh-group-chat`（或 `https://github.com/dunkplus/dsh-group-chat`）。

然后**重启 DSH**，并确认 **设置 → 插件** 里 **dsh-group-chat** 已启用。安装该 bundle（插件包）会自动登记它的 client 入口；面板页签在宿主启动时构建。

### 从源码安装（开发用）

```sh
git clone https://github.com/dunkplus/dsh-group-chat.git
cd dsh-group-chat
node scripts/build-client.mjs        # 从 src/client/ 重建 lib/client.js
node scripts/verify-backend.mjs      # 后端自测
```

把这个目录加到 DSH 档案里（**设置 → 插件 → 添加插件** 填本地路径，或 `dsh plugin --profile desktop add ./dsh-group-chat`），重启 DSH 并刷新页面。需要 Node.js `^22.19.0` 或 `>=24`（见 `engines` 声明）。

## 快速开始

1. **建群。** 在任意会话里直接用自然语言说：

   > 建一个开发群聊团队，叫「官网改版」，成员：前端、后端、测试、审计、文档。

   leader 调用 `devteam_create_team` 带上这份花名册，该会话随即获得写锁，团队写入 `.dev-team/<teamId>/`。也可以在面板的 **＋ 新建群聊** 表单里建群：填写名称、描述，并可选预置角色成员。

2. **打开群聊面板。** 右侧栏 → **群聊**（Chat）。页签自动注册；如果当前会话是某团队的 leader 且右侧栏处于收起状态，面板会自动切到群聊页签。

3. **让 leader 去领导。** 从现在起你只对 leader 说话。leader 在群聊里答复你（`devteam_say`）、派发任务书（`devteam_dispatch`），并在需要时催办成员。成员之间也可以直接对齐（`devteam_peer`）；这些消息会以「互聊」气泡出现在同一条聊天流里。

4. **验收。** 每次 `devteam_report` 都会以结构化汇报卡落在群聊里。把你的结论告诉 leader，由它用 `devteam_review` 记录（`accepted`，或带批注的 `revision`）。卡片上也有行内 **通过** / **打回** 按钮，打回必须填写意见；leader 仍可用 `devteam_review` 记录验收——两条路径驱动同一套状态机。

5. **扩编或精简。** 用 **＋ 拉人会话** 按钮（或 `devteam_pull`）把已打开的会话以成员身份拉进来，用 `devteam_hire` 加角色，用 `devteam_fire` 退休成员。其它任务一律 `devteam_dispatch` 入队——按顺序等待。

6. **解散或删除。** `devteam_dissolve` 结束团队：记录变为只读存档，在面板里仍可查看；leader 会话的写工具恢复，该会话可以再建新团队。要把团队彻底删掉，用工具栏的 **删除群聊** 入口（先确认；仍有未完成工作返回 `409 team-busy` 时才出现第二次确认并提供 **强制删除**），或调用 `POST team/delete`。仍有未完成工作的团队需要 `force: true`。

一条示意闭环：

```text
你 ──▶ leader（当前会话，已上写锁）
          │  devteam_dispatch(backend, "新增定价接口")
          ▼
        backend ──┬── devteam_peer(qa, "orders 接口新增 status 字段，枚举见任务书 §2")   ← 互聊 · 仅限执行层对齐
          │       └── devteam_report(t1, summary, changed_paths, upstream_impact, risks)
          │  devteam_review(t1, accepted)  ──▶ 自动放行队首的下一单
          ▼
        auditor ── devteam_report(t2, …)  ──▶ 你告诉 leader → devteam_review(t2, accepted)
```

## 角色

[`roles/`](roles/) 目录内置 9 个角色人设。建群时 leader 协议会先安排 5 个**核心**角色；另外 4 个**模板**角色按需雇入（`devteam_hire`，或面板里的 **造人** 表单）。其它任何角色名也会被接受——该成员会得到通用协作者人设。在未解散的群聊里，活跃成员的成员详情提供 **退休成员** 按钮与确认弹窗；leader 也可以用 `devteam_fire` 退休成员。

| 角色 id | 角色 | 负责什么 | 席位 |
|---|---|---|---|
| `frontend` | 前端工程师 · Frontend Engineer | 页面、组件、交互、状态管理、前端联调 | 核心 |
| `backend` | 后端工程师 · Backend Engineer | 接口、服务层、数据访问、联调支持 | 核心 |
| `qa` | 测试工程师 · QA Engineer | 测试用例、功能验证、回归执行、缺陷报告 | 核心 |
| `auditor` | 代码审计员 · Code Auditor | 对给定改动做安全、规范与架构合规审计 | 核心 |
| `docs-writer` | 文档工程师 · Docs Writer | 接口文档、变更记录、使用说明、汇报材料 | 核心 |
| `ui-ux` | UI/UX 设计师 · UI/UX Designer | 界面规范、交互流程、视觉规范、可用性；交付规范稿而非代码 | 模板 |
| `dba` | 数据库工程师 · DBA | 表结构评审、迁移、索引与慢查询、数据安全 | 模板 |
| `devops` | DevOps 工程师 · DevOps Engineer | 构建 / 部署脚本、持续集成（CI）、环境配置、运行运维 | 模板 |
| `architect` | 架构师 · Architect | 技术选型评审、模块边界、架构决策记录（ADR）、设计把关；交付方案与评审而非业务代码 | 模板 |

- 角色 id 先精确匹配，再走别名（`前端`、`后端`、`测试`、`审计`、`文档`、`设计`、`数据库`、`运维`、`架构师`……），仍无匹配则落为通用协作者。
- 角色就是一个结构统一的 Markdown 文件（你是谁、工作纪律、汇报格式）。要新增模板，照 [`roles/README.md`](roles/README.md) 写。
- 让成员留在自己车道上的四道约束：角色人设、每份任务书里写明的边界、互聊的「仅限执行层」规则，以及面板里「只向 leader 汇报」的规则。

## 工具

十二个 `devteam_*` 工具：十个归 leader，两个归成员（`devteam_report`、`devteam_peer`）。下表名称与源码逐字一致。

| 工具 | 调用方 | 作用 |
|---|---|---|
| `devteam_create_team` | Leader | 建群并让当前会话成为其 leader。`name`（默认取会话标题）、`description`、`roster`（`{ name, role, model?, reasoningEffort? }` 数组）。成员的子会话在首次派单时惰性创建。开启写锁。 |
| `devteam_dissolve` | Leader | 解散团队：释放写锁，记录转为只读存档。该会话之后可以再建新团队。 |
| `devteam_hire` | Leader | 加入一个角色成员：`name`、`role`，可选 `provider`、`model`、`reasoningEffort`。首个任务派发前不会建子会话。 |
| `devteam_fire` | Leader | 退休成员：`name`，可选 `reason`。中断其子会话；它队列里的任务保留，可重新分配。 |
| `devteam_pull` | Leader | 把一个已打开的会话拉入团队：`session`，可选 `mode` = `'join'`（默认，会话本体入团、不复制历史）或 `'fork'`（fork 复制成新成员会话）、`name`、`role`。源会话必须在当前宿主进程中。 |
| `devteam_dispatch` | Leader | 派任务：`member`、`subject`、`brief`，可选 `upstream_summary`。一律入队；成员空闲则立即启动，否则按 FIFO 等待。任务书必须自包含——成员看不到你的项目上下文。 |
| `devteam_review` | Leader | 对已汇报的任务记录验收结论：`task_id`、`verdict` 为 `accepted` 或 `revision`、`note`。`accepted` 放行该成员队列里的下一单；`revision` 把任务连同批注退回成员。 |
| `devteam_ask` | Leader | 向成员问话或补充指示，不创建任务：`member`、`message`。对作业中的成员是实时指引，对空闲成员是唤醒；以直聊形式记录在群聊里。 |
| `devteam_say` | Leader | 以 leader 身份向群聊发布一条消息：`message`。 |
| `devteam_status` | Leader | 快照：各成员及其当前任务与队列长度、最近任务、待验收列表。 |
| `devteam_report` | **仅成员** | 汇报任务结果：`task_id`、`summary`、`changed_paths`、`upstream_impact`（必填），可选 `risks`。任务转为 *reported* 并通知 leader。 |
| `devteam_peer` | **仅成员** | 直接给队友发消息做执行层对齐：`to`（队友名）、`content`（上限 4000 字符，按 Unicode 码点计数）。消息以 `peer` 条目写入聊天流，显示为「互聊」（peer chat）气泡。队友空闲 → 立即送达（steer 唤醒）；忙碌 → 排在其当前步骤之后；离线或无会话 → 只留群聊日志。超限时调用被拒绝并回报当前字数。不是派单：范围、验收标准、边界与优先级仍归 leader。 |

说明：

- 成员能看到 `devteam_report` 与 `devteam_peer` 以及通用工具。十个 leader 工具与两个委派工具——`subagent` 与 `subagent_fork`——已从成员工具集中移除；原生 `send_message` 与 `list_agents` 保留，仅用于同队协调（原生 `send_message` 不记入 `chat.jsonl`——见[已知边界](#已知边界)）。成员不能派单、验收，也不能再生成子智能体或分叉会话。
- `devteam_peer` 仅限成员：leader 要联系成员请用 `devteam_ask`；leader 调用 `devteam_peer` 会被拒绝并提示改用 `devteam_ask`。
- 面板路由与工具驱动同一套状态机（建群、全队对齐模型、雇人 / 退休、派单 / 撤单、验收、直聊、删除），所以通过路由做出的验收或变更与 leader 亲手做的没有区别。面板入口覆盖建群、雇人、退休、派单、撤单、全队对齐模型、直聊、拉人、删除、导出与行内验收；成员详情的 **退休成员** 弹窗提交 `member/fire`。
- 互聊是协调，不是命令：成员之间不能互相改动任务的范围、验收标准或优先级——leader 协议要求 leader 在验收时驳回任何超出任务书的互聊约定。只有 `devteam_peer` 消息会记入 `chat.jsonl`；原生 `send_message` 留在群聊日志之外。

## 主题

面板现已内置四套主题。在面板工具栏切换——选择持久化在浏览器里，读不到时回落到默认主题。所有颜色都是按 `[data-dtc-theme="…"]` 定义的 CSS 变量，面板跟随宿主的浅色 / 深色设置。

| 主题 | id | 风格 |
|---|---|---|
| **瓷雾玻璃**（Porcelain Glass） | `porcelain` | **默认。** 磨砂玻璃质感，柔和辉光。 |
| **赛博指挥舱**（Cyber） | `cyber` | 深空暗底、雷达网格、霓虹状态光带。 |
| **像素工坊**（Pixel） | `pixel` | 复古像素描边，暖色调。 |
| **极简纸感**（Zen） | `zen` | 低干扰纸张观感，高对比。 |

## 视图

| | 视图 | 状态 | 亮点 |
|---|---|---|---|
| A | **群聊（Group Chat）** | **已交付** | 九个内联 SVG（可缩放矢量图形）角色头像（`</>` 前端、⚙ 后端、✓ 测试、🛡 审计、📝 文档、🎨 UI/UX、🛢 数据库、🚀 运维、📐 架构，自定义角色用通用头像），各带渐变。状态光环跟随成员活跃度：`active` 流光脉冲、`reported` 紫色呼吸环、`queued` 琥珀色虚线环、空闲为安静环；被拉入的成员带 🔗 徽章。可收起的 KPI 指挥台、带行内 **通过 / 打回** 与 **J/K/A/R** 快捷键的透视叠层待审卡、分组气泡、含验收清单 / 改动文件列表 / 上下游影响条 / 风险块的结构化汇报卡、文件预览 / Git Diff 抽屉、带 20 分钟卡住提示与 **催办** 的实时工作条、离开摘要、类型 + 成员/任务筛选（含「互聊」peer 类型）、关键词高亮搜索、`@` 补全弹窗、可切换成员模型并提供 **退休成员** 弹窗的成员详情、简化的拉人会话弹窗、删除群聊入口、音效/彩带开关、四套主题。 |
| B | **Live Studio（实时研发办公室）** | **已交付** | 实时的「研发办公室」：成员与 leader 的动态矢量工位、六态动画、连向作业中或待验收工位的飞线光束，以及今日时间轴回放（播放 / 暂停 / 跳转）。已归档团队显示为只读快照。 |
| C | **任务看板与接力流图** | **已交付** | 四条任务泳道（待派 / 排队、作业中、待验收、完成；已撤单卡片以灰色留在「完成」），按任务推导的 SVG 接力流图，以及只读任务详情。 |
| D | **战报复盘** | **已交付** | 包含概览指标、成员战绩与任务明细的回溯复盘，并支持通过 `GET /export` 导出 Markdown（**导出战报（Markdown）**）。 |


## 安全

- **Leader 写锁。** `devteam_create_team` 与面板建群都会收紧 leader 会话的工具集，禁用 `edit`、`write`、`apply_patch`。leader 保留读 / 搜 / shell 工具，仅用于验证。写锁以 `writeLock` 存于 `team.json`，由 `devteam_dissolve` 释放——或者由 `team/delete` 把团队整个删除时按与解散相同的规则释放。宿主重启或插件重载后，写锁在 leader 首次调用 `devteam_*` 工具时才懒挂；那次调用之前的短暂窗口见[已知边界](#已知边界)。写锁条目以会话的规范 id（canonical id）为键，续命后的会话不会重复挂锁。
- **写锁是护栏，不是沙箱。** leader 仍可运行命令做验证（成员在自己的角色内亦然）。写锁是为了阻止 leader 绕过团队亲自动手，而不是用来困住一个恶意模型；对成员真正的边界是任务书和角色人设。
- **成员无法向上派单或委托。** 成员会话只有 `devteam_report`、`devteam_peer` 与通用工具。十个 leader 工具与两个委派工具——`subagent`（子智能体）与 `subagent_fork`（分叉子会话）——全部被过滤，因此成员不能派单、改验收结论，也不能再生成子智能体或分叉会话。原生 `send_message` 与 `list_agents` 保留，但只用于与队友的执行层协调；原生 `send_message` 不写入 `chat.jsonl`（见[已知边界](#已知边界)）。
- **互聊经过校验并留档。** `devteam_peer` 在团队锁内校验：发送者是活跃团队的已登记成员；接收者是未移除的队友且不是发送者本人；内容非空且不超过 4000 字符——按 Unicode 码点计数，一个 emoji 算 1 个字符；超限时调用被拒绝并回报当前字数（`直聊内容超过上限 4000 字符（当前 N 字符），请精简后再发`）。`peer` 条目 `{ from, to, content }` 在投递之前追加到 `chat.jsonl`，所以每条 `devteam_peer` 消息在面板里可见、可审计；接收者离线或无会话时只在群聊日志留档。leader 调用会被拒绝。（原生 `send_message` 不在留档范围——见[已知边界](#已知边界)。）
- **互聊不能重新规划工作。** 成员只能就执行细节对齐（接口字段、契约、错误码、数据格式、时序、组件归属、测试数据）。互相派任务或改动验收标准、边界、优先级都是禁止的；结论必须写进 `devteam_report`，超出任务书的约定 leader 会在验收时驳回。这是靠 leader 验收落实的协议规则，不是技术沙箱。
- **仅限页面访问的本地路由。** 每条 `/plugins/dev-team-chat/*` 路由（现有 18 条）只接受来自 DSH 页面的同源请求（校验 origin / referer / host）。宿主鉴权服务不可用时路由 fail-closed（503）。`curl` 等非页面客户端按设计得到 `401`。
- **删除范围限于团队状态。** `team/delete` 只删除工作区状态根目录内该团队的目录：解析后落到根目录之外的路径（例如经由符号链接）以 `403` 拒绝。删除前会尽力中断该团队的成员子会话（以会话本体拉入的成员不打断），并按与解散相同的规则释放 leader 的写锁。仍有未完成任务或活跃成员的活跃团队需要 `force: true`，否则返回 `409 { code: 'team-busy' }`；已解散的团队直接删除。
- **团队名先校验再落盘。** `team/create` 遇到会生成 Windows 保留设备名（`CON`、`PRN`、`AUX`、`NUL`、`COM1`–`COM9`、`LPT1`–`LPT9`）的团队名，会以 `400` 和明确文案拒绝，什么都不写入磁盘。`devteam_create_team` 工具执行同样的校验，此类名字同样拒绝。只是形似的名字（例如 `console`、`COM10`）正常通过。已有团队的 id 不受影响。
- **已删除的团队返回 `404`。** 团队删除后，对该 team id 的 `GET chat` 与 `POST send` 返回 `404`（`团队不存在：<teamId>`），而不是空聊天流或假装成功。已解散的团队 `POST send` 仍返回 `409`；`GET chat` 对已解散团队仍可读取（只读存档）。`/send` 的存在性校验在团队锁内重读团队后再做，因此与删除并发的发送既不会投递，也不会写入已删除团队的记录。
- **工作区范围内取文件的预览。** `file-preview` 路由（文件内容或 Git diff）会解析真实路径、归一化大小写，越出会话工作区的路径（含跨盘符路径）一律 `403` 拒绝。过大或二进制的文件会标记为已截断 / 二进制而不是直接流式返回。面板的只读文件预览抽屉使用该路由。
- **数据只在本地。** 所有状态都是 `<workspace>/.dev-team/<teamId>/` 下的纯文本文件；有团队的工作区注册表保存在 `~/.dsh/dev-team-chat/workspaces.json`，供面板跨工作区切换。插件不带遥测、不引第三方脚本；模型流量走 DSH 自己的 provider 与凭据，插件不会把凭据复制进团队状态。
- **解散后的团队仍可查看。** 解散会把记录翻转为只读存档：历史在面板里仍可查看，但团队不再接受新工作。删除则把团队目录永久移除。

## 兼容性

- **已实测宿主：** Windows 上的 DeepSeek Harness **0.4.0-rc.1**（DSH Desktop / Web GUI）。机器可读的声明在 [`compatibility.json`](compatibility.json)：`recommendedHost` 与 `supportedHosts` 里唯一的条目都是 `0.4.0-rc.1`。
- **仅声明、未认证：** 包清单声明了 `dsh >= 0.3.0-rc.1` 与 Node `^22.19.0 || >=24`。更早的宿主版本没有针对 v1.0 验证过——在被列入 `compatibility.json` 之前一律视为不支持。
- **侧栏集成：** 装了 `dsh-better-sidebar` 时面板通过它注册页签，否则用 DSH 原生右侧栏页签。其它插件（包括 `@nanmicoder/dsh-agent-teams`）可与之并存。
- **平台：** 仅在 Windows 上实测。代码是纯 Node ESM（ES 模块）、没有平台相关依赖，但 macOS / Linux 未测试。

## 常见问题（FAQ）

**建团队需要新开会话吗？**
不需要。任意会话都能成为 leader，并保留它已有的上下文。在你正在干活的会话里说「建个群」（或直接描述你想要的团队）即可。

**装好插件但看不到「群聊」页签。**
确认 **设置 → 插件** 里 **dsh-group-chat** 已启用，重启 DSH（client bundle 在宿主启动时组装），再刷新页面。页签出现在右侧栏的页签条里；只有当当前会话是某团队的 leader 且右侧栏收起时，面板才会自动切到它。

**我改了 `lib/*.js`，怎么重载？**
在插件管理器里把插件**关掉再打开**（一次真正的 off → on 翻转；对已启用的插件点启用是空操作）。改宿主侧代码不需要重启 DSH。leader 的写锁会在下一次 `devteam_*` 调用时懒挂——在那次调用之前，重载或重启后的 leader 会话处于短暂的无锁状态（见[已知边界](#已知边界)）。

**我改了 `src/client/*` 并刷新——没变化。**
client 代码在构建时被打包进 `lib/client.js`，由宿主在启动时加载。先跑 `node scripts/build-client.mjs`，然后**重启 DSH**（只刷新页面不会重建 client 图，原地重载改过的 client 还可能让页面白屏）。如果源码没变，就不需要重新构建。

**leader 会写代码吗？**
不会。建群即禁用 leader 的 `edit` / `write` / `apply_patch` 工具；leader 只读、验证、用任务书派活。如果你真的想让它重新编辑文件，解散团队（`devteam_dissolve`）或用 `team/delete` 删除团队（团队仍活跃时带 `force: true`）——删除会按与解散相同的规则释放写锁。

**成员之间可以互相说话吗？**
可以——但仅限执行层对齐。成员调用 `devteam_peer` 传 `to` 与 `content`（最多 4000 字符，按 Unicode 码点计数——一个 emoji 算 1 个），或用原生 `send_message`。`devteam_peer` 消息以 `peer` 条目写入聊天流并显示为「互聊」（peer chat）气泡。空闲队友立即收到（steer 唤醒，不经过任务队列）；忙碌的排在其当前步骤之后；离线或无会话的只在群聊日志留档。原生 `send_message` 也能送达，但不记入 `chat.jsonl`，也不受 4000 字符校验约束（见[已知边界](#已知边界)）。成员之间不能互派任务，也不能改动验收标准、边界或优先级——这些仍归 leader 和你，超出任务书的约定 leader 会在验收时驳回。leader 自己不能调用 `devteam_peer`，它用 `devteam_ask`。

**成员汇报了，但我想给它换个模型。**
打开成员详情选模型（provider / model / reasoning effort）。改动保存后在下次派单生效；手上有进行中任务的成员会被拒绝（busy），直到其汇报被验收。面板的 **全队对齐模型** 表单（以及背后的 `team/model` 路由）会把同一选择应用到所有空闲成员并跳过忙碌成员。

**怎么删除一个群聊？**
用 `team/delete` 路由：`POST /plugins/dev-team-chat/team/delete`，请求体 `{ team, force? }`（可选 `workspace`）。返回 `{ ok, report, deleted }`。已解散的团队直接删除：中断其成员子会话并移除团队目录。仍有未完成任务（queued / active / reported）或活跃成员的活跃团队会返回 `409 { error, code: 'team-busy' }`，除非 `force: true`；删除团队（无论是否强删）会按与解散相同的规则释放 leader 的写锁（仅当该 leader 没有其它持有写锁的活跃团队时）。在面板里，工具栏的 **删除群聊** 按钮先确认，只有收到 `409 team-busy` 后才提供 **强制删除**；该路由仍可供脚本调用。删除之后，对该团队 id 的 `GET chat` 与 `POST send` 返回 `404`。

**leader 会话关了 / 宿主重启了——团队会丢吗？**
不会。团队、任务与聊天都在磁盘上。面板会显示 leader 是否在线；leader 离线时，用户消息会记入聊天流但不投递，成员汇报则留在流里等 leader 回来。从已打开会话*拉入*的成员，只有在那个会话存活于宿主进程时才能收到投递——若它已关闭，`devteam_fire` 掉它再重新拉一次。

**为什么 `curl http://127.0.0.1:<port>/plugins/dev-team-chat/state` 返回 401？**
设计如此。所有面板路由只接受来自 DSH 页面的同源请求，不提供公开 HTTP API。

**它和 `agent-teams` 有什么区别？**
`@nanmicoder/dsh-agent-teams` 是完整的质量流水线：计划审批、依赖 DAG、review / repair 循环、集成门。dsh-group-chat 群聊优先、更轻：一个 leader、一份花名册、任务书、验收，再加上一块你工作于其中的群聊面板。它在 MIT 许可下复用了 agent-teams 的 Web 路由与存储原语。想要严格的编排流水线用 agent-teams；想要一间群聊室里的团队用 dsh-group-chat。两者可以并装。

**我的数据在哪里？可以清理吗？**
全部在 `<workspace>/.dev-team/<teamId>/`（`team.json`、`chat.jsonl`），外加 `~/.dsh/dev-team-chat/workspaces.json` 里的工作区注册表。解散团队可保留只读存档；用 `team/delete`（或直接删目录）可彻底移除。`stateDir`（默认 `.dev-team`）与 `maxMembers`（默认 `8`）可在插件配置里改。

## 实现细节

### 配置

| 配置项 | 默认值 | 含义 |
|---|---|---|
| `stateDir` | `.dev-team` | 会话工作区内的状态根目录：`<workspace>/<stateDir>/<teamId>/`。 |
| `maxMembers` | `8` | 单个团队的成员上限（建群花名册、`devteam_hire` 与 `devteam_pull` 共用）。 |

### 状态文件

```text
<workspace>/.dev-team/<teamId>/
├── team.json     花名册、任务、队列、writeLock、dissolvedAt
└── chat.jsonl    追加式聊天流（system、user、assignment、direct、peer、report、review、leader）
```

一条 `peer` 条目记录 `{ from, to, kind: 'peer', content }`——谁对谁说了什么。

### 面板路由

18 条路由全在 `/plugins/dev-team-chat/` 下，仅限页面访问（同源）：6 条 GET/HEAD 与 12 条 POST。成功响应带 `{ ok: true, … }`，失败带 `{ error }`，状态码为 400 / 401 / 403 / 404 / 409 / 503。

| 方法 | 路由 | 用途 |
|---|---|---|
| GET | `state` | 面板用的团队快照：团队、成员、任务、在线状态、其它工作区。 |
| GET | `chat` | 团队的聊天流（尾部）；团队不存在（含已删除）时返回 `404`。 |
| GET | `roles` | 供选择器用的内置角色列表。 |
| GET | `sessions` | 可用于「拉人会话」的存活会话。 |
| POST | `send` | 把输入框消息发给 leader 会话（steer）。团队不存在（已删除）返回 `404`，已解散返回 `409`；校验、落盘与投递都在团队锁内完成。 |
| POST | `member/pull` | 把已打开会话拉入团队。body 的 `mode`：`'join'`（默认，会话本体入团）或 `'fork'`（fork 复制成新成员）。 |
| POST | `member/model` | 切换成员的 provider / model / reasoning effort（下次派单生效）。 |
| POST | `member/hire` | 添加成员。 |
| POST | `member/fire` | 退休成员。 |
| POST | `member/ask` | 直聊 / 催办成员。 |
| POST | `team/create` | 从面板建群。团队名若会生成 Windows 保留设备名（`CON`、`PRN`、`AUX`、`NUL`、`COM1`–`COM9`、`LPT1`–`LPT9`）返回 `400`，不落盘。 |
| POST | `team/model` | 全队对齐到同一模型（跳过忙碌成员）。 |
| POST | `team/delete` | 删除群聊：请求体 `{ team, force? }`（可选 `workspace`）→ `{ ok, report, deleted }`；活跃团队仍有未完成任务或活跃成员且 `force !== true` 时返回 `409 { error, code: 'team-busy' }`；删除后对该团队 id 的 `chat` / `send` 返回 `404`。 |
| POST | `task/dispatch` | 派发任务。 |
| POST | `task/cancel` | 取消排队中的任务。 |
| POST | `task/review` | 记录验收结论：`accepted` 或 `revision`（附批注）。 |
| GET/HEAD | `file-preview` | 只读查看文件内容或 Git diff，严格限定在工作区内。 |
| GET/HEAD | `export` | 团队的 Markdown 战报。 |

关于 `team/delete` 的说明：

- **活跃团队还有未完成工作 → `409`。** 团队未解散且仍有处于 `queued` / `active` / `reported` 的任务，或仍有正在忙碌的成员时，除非传入 `force: true`，调用会被拒绝并返回 `409` 与 `code: 'team-busy'`。已解散的团队、或没有未竟事项的活跃团队，直接删除。
- **删掉的是什么。** 先尽力中断团队的成员子会话（以会话本体拉入的成员不打断），再移除团队目录（`team.json`、`chat.jsonl`）。删除前会校验目标位于工作区状态根目录之内（否则 `403`）。
- **写锁释放。** 删除团队（无论是否强删）时，按与 `devteam_dissolve` 相同的规则释放 leader 的写锁：如果该 leader 没有其它持有写锁的活跃团队，就恢复它的写工具。
- **删除之后 → `404`。** 对已删除团队 id 的 `GET chat` 与 `POST send` 返回 `404`，文案 `团队不存在：<teamId>`（此前 `chat` 会以 `200` 返回空聊天流，`send` 可能在不投递的情况下回报成功）。已解散团队在 `/send` 上仍返回 `409`。`/send` 的校验在团队锁内重读团队后再做，因此与删除并发的发送会得到 `404` 拒绝——既不投递，也不会写进 `chat.jsonl`。
- **面板入口。** 工具栏的 **删除群聊** 按钮先确认，且仅在收到 `409 team-busy` 时二次确认后才发送 `force: true`。

### 项目结构

```text
lib/                宿主侧：index.js（路由 + 配置）、tools.js（devteam_* 工具 + 面板操作）、
                    state.js / storage.js（团队状态、原子写、锁）、mailbox.js、member-runtime.js
                    （成员工具过滤）、compat.js、roles.js、persona.js、preview.js、export.js、web-routes.js
lib/client.js       构建产物：client bundle（由 src/client/ 生成）
src/client/         面板 UI 源码：runtime、constants、appearance、chatModel、panelModel、api、hooks、
                    components/、entry
roles/              九个角色人设（Markdown）+ roles/README.md
leader-protocol.md  以系统提示词段落注入会话的 leader 协议
scripts/            build-client.mjs（零依赖打包器）、verify-backend.mjs（后端自测）、
                    verify-http.mjs（针对 18 条已注册路由的 HTTP 冒烟探针）
compatibility.json  已实测宿主矩阵
```

### 开发与验证

```sh
node scripts/build-client.mjs               # 从 src/client/ 重建 lib/client.js
node scripts/verify-backend.mjs             # 后端自测 —— 85 项，85/85 通过（2026-12-30，v1.0 终稿）
node scripts/verify-http.mjs [baseUrl]      # 对运行中宿主的 HTTP 冒烟探针 —— 18 条路由，40 项探针（2026-12-30 真机实测 PASS 40 / FAIL 0）
node scripts/verify-http.mjs --self-test    # 用内置 mock 校验探针本身（16/16）
node scripts/verify-http.mjs --with-backend # 先跑后端套件，再跑 HTTP 探针
```

- **后端自测。** `verify-backend.mjs` 当前 85 项全部通过（2026-12-30，v1.0 终稿；运行 `node scripts/verify-backend.mjs` 可复现）。其中包含成员直聊（`devteam_peer`）、群聊删除（`team/delete`）、写锁收尾用例，以及 ⑰ 段——第二轮审计修复回归：成员禁 `subagent_fork`、续命会话的撤单中断、写锁按规范 id（canonical id）归一、`/send` 与并发删除竞争、Windows 保留设备名、互聊的 Unicode 码点计数。
- **HTTP 冒烟探针。** `verify-http.mjs` 向运行中的宿主发真实请求，核对 18 条 `/plugins/dev-team-chat/*` 路由是否拒绝未鉴权调用（`401`，宿主返回 `403` 时也计通过）、未知路径返回 `404`、非法方法被拒绝。退出码：`0` 全部探针通过，`1` 有断言失败，`2` 无法连接 / 用法错误。`--self-test` 不需要宿主：对内置 mock，healthy 场景 40/40 探针通过，单个泄漏探针失败并以退出码 `1` 结束，静默宿主则以退出码 `2` 结束（自检断言 16/16）。

## 致谢与许可

[MIT](LICENSE) © 2026 the dsh-group-chat contributors.

dsh-group-chat 复用 [`@nanmicoder/dsh-agent-teams`](https://github.com/NanmiCoder/dsh-agent-teams)（作者：程序员阿江 Relakkes，同为 MIT 许可）的基础原语：`lib/web-routes.js` 原样复用，`lib/storage.js` 改编自其 `lib/state.js` 的存储原语（原子写、锁、零字节隔离、Unicode 安全键）。原始版权声明与本项目声明一并保留在 [LICENSE](LICENSE) 中。

---

## 交流与支持

- **加个微信，交个朋友** —— 欢迎扫码加我好友，聊聊 DSH、多智能体协作，或者任何 AI 工程话题。
- **觉得有用，请我喝杯咖啡** —— 如果这个插件帮到了你，欢迎扫码赞赏支持。你的支持是我持续维护与迭代的动力。

<table>
  <tr>
    <td align="center" width="50%"><b>微信好友 · 交流</b><br><img src="assets/readme/wechat-friend.jpg" width="260" alt="微信好友二维码"></td>
    <td align="center" width="50%"><b>微信赞赏 · 支持</b><br><img src="assets/readme/wechat-pay.jpg" width="260" alt="微信赞赏码"></td>
  </tr>
</table>