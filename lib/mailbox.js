/**
 * dev-team-chat 信箱：每收件人一个 inbox/<key>.jsonl。
 *
 * 目录布局与 dsh-agent-teams 一致：<workspace>/<stateDir>/<teamId>/inbox/<recipient>.jsonl，
 * 便于将来工具与状态互相迁移。包0 只提供追加/读取原语；包2 将按
 * docs/研读报告-AgentTeams.md D 节扩展消息溯源字段
 * （taskId/sourceTaskId/sourceAttemptId/attemptId/deliveredAt/readAt）与
 * 已读确认（acknowledge）机制。
 */
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { appendJsonLine, readJsonLines, sanitizeKey, withLock } from './storage.js';

/** 队长信箱 key。成员名单校验必须禁止成员占用该名字（包2 落实）。 */
export const CAPTAIN_KEY = 'captain';

/** 一个信箱消息的最小形状。包2 会加溯源字段，此处保持向后兼容。 */
export function inboxPath(root, teamId, recipient) {
    return join(root, sanitizeKey(teamId), 'inbox', `${sanitizeKey(recipient)}.jsonl`);
}

/**
 * 追加一条信箱消息并返回完整记录。
 * @param extra - 可选的 kind（'assignment' 派单 | 'report' 汇报 | 'direct' 直聊 | 'system'）、
 *                taskId、from 等字段；kind 驱动包3 的气泡分类。
 */
export async function appendInboxMessage(root, teamId, recipient, content, extra = {}) {
    const message = {
        id: randomUUID(),
        from: String(extra.from ?? CAPTAIN_KEY),
        to: recipient,
        kind: String(extra.kind ?? 'direct'),
        content: String(content),
        ts: Date.now(),
        ...(extra.taskId !== undefined ? { taskId: String(extra.taskId) } : {}),
    };
    await withLock(`inbox:${root}:${teamId}:${recipient}`, async () => {
        await appendJsonLine(inboxPath(root, teamId, recipient), message);
    });
    return message;
}

/** 读取一个信箱的全部消息（按写入顺序）。 */
export async function readInbox(root, teamId, recipient, onMalformed) {
    return withLock(`inbox:${root}:${teamId}:${recipient}`, async () =>
        readJsonLines(inboxPath(root, teamId, recipient), onMalformed));
}
