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
const CAPTAIN_KEY = 'captain';

/** 某个收件人的信箱文件路径。 */
function inboxPath(root, teamId, recipient) {
    const teamKey = sanitizeKey(teamId), recipientKey = sanitizeKey(recipient);
    return join(root, teamKey, 'inbox', `${recipientKey}.jsonl`); }

/** 同一信箱的互斥锁 key（root / teamId / recipient 用原始入参拼，不提前折叠）。 */
const mailboxLockKey = (root, teamId, recipient) => `inbox:${root}:${teamId}:${recipient}`;

/**
 * 组装一条待落盘的信箱消息。
 * extra 可带 from（缺省为 captain）、kind（缺省 direct）、taskId（缺省不写该字段）。
 */
function buildInboxMessage(recipient, content, extra) {
    const base = { id: randomUUID(), from: String(extra.from ?? CAPTAIN_KEY), to: recipient,
        kind: String(extra.kind ?? 'direct'), content: String(content), ts: Date.now() };
    return extra.taskId === undefined ? base : { ...base, taskId: String(extra.taskId) }; }

/**
 * 追加一条信箱消息，返回完整记录（含 id / ts）。
 * 同一信箱的并发追加会在信箱锁里排队。
 */
async function appendInboxMessage(root, teamId, recipient, content, extra = {}) {
    const message = buildInboxMessage(recipient, content, extra);
    const target = inboxPath(root, teamId, recipient);
    await withLock(mailboxLockKey(root, teamId, recipient), () => appendJsonLine(target, message));
    return message; }

/** 按写入顺序读取某个信箱的全部消息；坏行交给 onMalformed。 */
async function readInbox(root, teamId, recipient, onMalformed) {
    const target = inboxPath(root, teamId, recipient);
    return withLock(mailboxLockKey(root, teamId, recipient), () => readJsonLines(target, onMalformed)); }

export { CAPTAIN_KEY, inboxPath, appendInboxMessage, readInbox };
