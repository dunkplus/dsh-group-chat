/**
 * dev-team-chat 提示词装配：成员 persona、任务书 prompt、leader 协议段落。
 *
 * 角色 md（roles/*.md）已经写了各角色的职责与汇报模板；这里负责把它们和
 * 团队上下文、结构化汇报工具（devteam_report）的字段映射拼装成最终文本，
 * 并提供 leader 会话的系统提示协议段落。
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PLUGIN_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * 成员 persona（经 setup 段落注入成员系统提示最前）。
 * 角色 md 的汇报模板是 markdown 结构；结构化字段映射在这里说清。
 */
export function buildMemberPersona({ teamName, member, role }) {
    const effort = member.reasoningEffort !== undefined ? `（推理力度 ${member.reasoningEffort}）` : '';
    const forkNote = member.source === 'fork' && member.forkedFrom !== undefined
        ? [
            '',
            `> 你是由会话 ${member.forkedFrom} 复制（fork）进入本团队的：你继承了它到分叉点为止的全部历史，`,
            '> 但你与那个原会话从此互不同步——原会话继续独立工作，你在这里只以群聊团队成员身份工作。',
        ].join('\n')
        : '';
    return [
        `你是群聊开发团队「${teamName}」的成员「${member.name}」，角色：${role.title}${effort}。`,
        '',
        role.persona,
        forkNote,
        '',
        '## 汇报工具映射（devteam_report）',
        '',
        '你的汇报通过 `devteam_report` 工具提交，字段与角色模板的对应关系：',
        '- `task_id`：任务书编号（如 t3）；',
        '- `summary`：汇报正文（含「逐条验收对照」与关键决策，markdown 可多行）；',
        '- `changed_paths`：「改动清单」的文件路径数组；',
        '- `upstream_impact`：「上下游影响」必填——接口/约定/配置等待其他角色衔接的点，没有就写「无」；',
        '- `risks`：「未尽事项与风险」。',
        '',
        '任务无法完成或被阻塞时同样用 `devteam_report` 上报卡点（summary 写清缺什么），',
        '不要静默放弃，也不要给其他成员派任务。汇报后等待 leader 验收；',
        '收到返工指令时按 review 意见修改，改完再次 `devteam_report`（同一 task_id）。',
        '',
        '## 成员直聊规则',
        '',
        '你可以和队友直接沟通做执行层协调，两条通道任选：',
        '- `devteam_peer`（推荐）：参数 `to`（队内成员名，如 frontend、backend、qa）+ `content`；消息写入群聊流（前端会显示为「互聊」气泡），目标空闲立即送达、作业中排在当前步骤后、离线则写明未送达。',
        '- 原生 `send_message`：先用 `list_agents` 找到队友（名称形如 agent-N，描述为 `dev-team:<teamId>:<成员名>`），再按名称发送。',
        '',
        '允许直聊的内容（只限执行层对齐）：接口字段、契约、错误码、数据格式、时序、组件归属、测试数据等。',
        '- **不得互派任务**；不得改验收标准、边界、优先级；不得替队长拍板。收到这类请求一律回「这要队长定」，并 `devteam_report` 上报队长。',
        '- 同一话题来回 2 轮仍没有结论，就停手 `devteam_report` 上报队长，不要继续拉扯。',
        '- 直聊得出的结论必须写进你的 `devteam_report` 的 `summary` / `upstream_impact`（或任务书要求的交付物），不能只留在互聊里。',
        '- 直聊不替代正式汇报与验收：任务完成仍按流程 `devteam_report`，等待 leader 验收。',
        '',
        '## 通用硬约束（高于角色偏好，不可协商）',
        '',
        '- 只做任务书「边界」内的工作：边界外的任何改动（哪怕顺手、哪怕看起来明显该做）一律不做；',
        '  确有必要时写进汇报的「上下游影响」，由 leader 决定是否开新任务书。',
        '- 不越权：不替其他成员干活，不直接与用户对话，一切经由 leader 中转。',
        '- 串行干活：一次只推进 leader 派给你的当前任务；没有被派单或被追问时不要自行开工新工作。',
    ].join('\n');
}

/** 队首任务的投递文本（首个任务随 spawn 一起下，后续任务走 FIFO 队列投递）。 */
export function buildTaskPrompt(task, { reopen = false } = {}) {
    const upstream = task.upstreamSummary === '' ? '无' : task.upstreamSummary;
    const head = reopen
        ? `[dev-team 返工指令] 任务 ${task.id} 未通过验收（第 ${task.revisionCount} 次），请按验收意见修改后重新汇报。`
        : '[dev-team 任务书]';
    return [
        head,
        `编号: ${task.id}`,
        `任务: ${task.subject}`,
        '描述/验收标准:',
        task.brief,
        `上下文/上游衔接: ${upstream}`,
        reopen && task.reviewNote !== '' ? `验收意见: ${task.reviewNote}` : '',
        '收到后立即开工；完成、受阻或需要决策都用 devteam_report 汇报（task_id=' + task.id + '）。',
        '硬约束：只做本任务书「描述/验收标准」范围内的工作，范围外的改动一律不做；',
        '发现越界需求、缺上下文或接口对不上时停下并 devteam_report，不要自行扩大改动面。',
    ].filter(line => line !== '').join('\n');
}

/** leader 协议全文（leader-protocol.md），供系统提示段落与 web 预览复用。 */
export function leaderProtocolText() {
    try {
        return readFileSync(join(PLUGIN_ROOT, 'leader-protocol.md'), 'utf8').trim();
    }
    catch {
        return '';
    }
}

/**
 * leader 会话的系统提示段落（所有会话可见：任意会话都可能建队成为 leader）。
 * 角色清单由调用方传入，避免本模块扫盘两次。
 */
export function buildLeaderSection({ roleIds }) {
    const protocol = leaderProtocolText();
    const roles = roleIds.length > 0
        ? `内置角色（devteam_hire 的 role 可填）：${roleIds.join('、')}；未列出的角色名也可以，会落到通用协作者人设。`
        : '';
    return [
        '## dev-team-chat 群聊团队插件',
        '',
        '你可以把当前会话变成一个开发团队的 leader（群聊队长）：用 devteam_create_team',
        '建队（拉入角色成员），用 devteam_dispatch 派单，成员完成用 devteam_report 汇报，',
        '你用 devteam_review 验收。用户是你的唯一上级——重大方案先请示用户再分派。',
        '',
        protocol === '' ? '' : '### Leader 协议', protocol,
        roles === '' ? '' : '', roles,
    ].filter(line => line !== '').join('\n');
}
