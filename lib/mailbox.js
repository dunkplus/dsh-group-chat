/**
 * mailbox.js — 团队信箱：每个收件人一条 JSONL 消息流。
 *
 * 文件布局：<root>/<teamId>/inbox/<recipient>.jsonl（teamId 与 recipient 都经
 * sanitizeKey 折叠成安全路径段）。追加与读取共用同一把信箱锁，保证进程内
 * 读到的顺序与写入顺序一致。目前只提供追加 / 回读原语。
 */
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { appendJsonLine, readJsonLines, sanitizeKey, withLock } from './storage.js';

/** 队长在信箱命名空间里的保留 key；成员名不得占用它。 */
export const CAPTAIN_KEY = 'captain';

/** 某个收件人的信箱文件路径。 */
export function inboxPath(root, teamId, recipient) {
    const teamKey = sanitizeKey(teamId);
    const recipientKey = sanitizeKey(recipient);
    return join(root, teamKey, 'inbox', `${recipientKey}.jsonl`);
}

/** 同一信箱的互斥锁 key（root / teamId / recipient 用原始入参拼，不提前折叠）。 */
function mailboxLockKey(root, teamId, recipient) {
    return `inbox:${root}:${teamId}:${recipient}`;
}

/**
 * 组装一条待落盘的信箱消息。
 * extra 可带 from（缺省为 captain）、kind（缺省 direct）、taskId（缺省不写该字段）。
 */
function buildInboxMessage(recipient, content, extra) {
    const message = {
        id: randomUUID(),
        from: String(extra.from ?? CAPTAIN_KEY),
        to: recipient,
        kind: String(extra.kind ?? 'direct'),
        content: String(content),
        ts: Date.now(),
    };
    if (extra.taskId !== undefined)
        message.taskId = String(extra.taskId);
    return message;
}

/**
 * 追加一条信箱消息，返回完整记录（含 id / ts）。
 * 同一信箱的并发追加会在信箱锁里排队。
 */
export async function appendInboxMessage(root, teamId, recipient, content, extra = {}) {
    const message = buildInboxMessage(recipient, content, extra);
    await withLock(mailboxLockKey(root, teamId, recipient), async () => {
        await appendJsonLine(inboxPath(root, teamId, recipient), message);
    });
    return message;
}

/** 按写入顺序读取某个信箱的全部消息；坏行交给 onMalformed。 */
export async function readInbox(root, teamId, recipient, onMalformed) {
    return withLock(mailboxLockKey(root, teamId, recipient), async () =>
        readJsonLines(inboxPath(root, teamId, recipient), onMalformed));
}
