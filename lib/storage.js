/**
 * storage.js — 本地持久化基础原语。
 *
 * 职责：
 *  - 进程内按 key 串行化异步写操作（withLock / lockQueueKeys）；
 *  - 把任意名称折叠为安全的路径段（sanitizeKey）；
 *  - 原子写文本文件（临时文件 + fsync + rename，Windows 被占用时降级为直接覆盖）；
 *  - JSONL 追加与读取；空白 / 零填充的断电残留文件会被隔离；
 *  - 转导出上层需要的同步 fs 方法。
 *
 * 锁只在单进程内生效；跨进程的并发写由调用方保证不会同时写同一团队目录。
 */
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { mkdir, open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

/** key 折叠后允许保留的最大码点数；超过则截断并追加摘要。 */
const KEY_MAX_CODEPOINTS = 48;
/** 摘要后缀长度（sha256 十六进制前若干位）。 */
const KEY_DIGEST_CHARS = 8;

/** 视为「空白」的字符：NUL、制表、换行、回车、空格与 BOM。 */
const BLANK_CHAR_CODES = new Set([0x00, 0x09, 0x0a, 0x0d, 0x20, 0xfeff]);

/** 原子替换时，rename 可重试的错误码（Windows 上目标文件被短时占用）。 */
const BUSY_RENAME_CODES = new Set(['EPERM', 'EACCES', 'EBUSY', 'EEXIST', 'ENOTEMPTY']);
/** rename 重试次数（不含第一次尝试）。 */
const RENAME_RETRY_LIMIT = 3;
/** 两次 rename 尝试之间的等待毫秒数。 */
const RENAME_RETRY_PAUSE_MS = 50;

/**
 * 判断一段文本是否完全由空白 / NUL 组成（断电后未落盘的零填充文件特征）。
 * 空字符串也算。
 */
export function isZeroFilledContent(raw) {
    for (let index = 0; index < raw.length; index += 1) {
        if (!BLANK_CHAR_CODES.has(raw.charCodeAt(index)))
            return false;
    }
    return true;
}

/** 状态文件内容为空或全零填充时抛出的错误（断电崩溃特征）。 */
export class ZeroFilledStateError extends Error {
    name = 'ZeroFilledStateError';
}

/**
 * 把空白 / 零填充的文件改名隔离为 `<file>.zero-filled-<时间戳>`，
 * 返回隔离后的路径；文件不是空白内容或任何一步失败时返回 undefined。
 */
export async function quarantineZeroFilledFile(file) {
    let raw;
    try {
        raw = await readFile(file, 'utf8');
    }
    catch {
        return undefined;
    }
    if (!isZeroFilledContent(raw))
        return undefined;
    const archived = `${file}.zero-filled-${Date.now()}`;
    try {
        await rename(file, archived);
    }
    catch {
        return undefined;
    }
    return archived;
}

/** 每个写作用域一把「进程内互斥队列」：key → 队列尾部的 promise。 */
const scopeQueues = new Map();

/** 造一个可手动放行的闸门 promise（调用 release 后 promise 才落定）。 */
function openGate() {
    let release;
    const promise = new Promise((resolve) => { release = resolve; });
    return { promise, release };
}

/**
 * 在同一 key 的互斥队列中执行 fn：前一个持锁者的 fn 结束前，本次调用不会开始。
 * 返回 fn 的返回值 / 异常；fn 结束后自动放行下一个等待者。
 */
export async function withLock(key, fn) {
    const previous = scopeQueues.get(key) ?? Promise.resolve();
    const gate = openGate();
    const ownTail = previous.then(() => gate.promise);
    scopeQueues.set(key, ownTail);
    await previous;
    try {
        return await fn();
    }
    finally {
        gate.release();
        // 只有自己仍是队尾时才清理，避免误删后来者的队列占位。
        if (scopeQueues.get(key) === ownTail)
            scopeQueues.delete(key);
    }
}

/** 当前仍有持锁或等待者的作用域 key 列表（诊断用）。 */
export function lockQueueKeys() {
    return [...scopeQueues.keys()];
}

/** 取名称的短摘要，用来区分折叠后互相冲突的名字。 */
function shortDigest(name) {
    return createHash('sha256').update(name).digest('hex').slice(0, KEY_DIGEST_CHARS);
}

/**
 * 把用户提供的名称折叠成可安全用作路径段 / 文件名的 key。
 * 各文字的字母与数字保留（中文、西里尔、希腊文等仍可读且互不混淆），
 * 其余字符（空格、标点、路径分隔符、控制字符）一律并成 `-`。
 * 完全取不出字母数字时用摘要生成 `k-<digest>`；超长时截断并追加摘要。
 */
export function sanitizeKey(name) {
    const folded = name.normalize('NFC').trim().toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '-')
        .replace(/^-+|-+$/g, '');
    if (folded === '')
        return `k-${shortDigest(name)}`;
    const points = Array.from(folded);
    if (points.length > KEY_MAX_CODEPOINTS)
        return `${points.slice(0, KEY_MAX_CODEPOINTS).join('')}-${shortDigest(name)}`;
    return folded;
}

/** 等一会儿，给短暂占用目标文件的进程让路。 */
function pause(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 目标文件被短暂占用（Windows 上 rename 失败）时可重试的错误。 */
function isTransientRenameError(error) {
    if (!(error instanceof Error))
        return false;
    const code = error.code;
    return typeof code === 'string' && BUSY_RENAME_CODES.has(code);
}

/** 删除临时文件，失败忽略（它只是残留物）。 */
async function dropTempFile(temporary) {
    await rm(temporary, { force: true }).catch(() => undefined);
}

/**
 * 把已写好的临时文件换到目标位置：优先 rename（原子）；
 * rename 遇到可重试的占用错误时等一会儿再试；仍失败或遇到其它错误时，
 * 直接把内容覆盖写入目标文件（降级路径）。临时文件无论如何都会清理；
 * 降级直写也失败时抛出 AggregateError，同时带上 rename 与直写两个错误。
 */
async function replaceWithTempFile(temporary, file, content) {
    let renameError;
    for (let attempt = 0; attempt <= RENAME_RETRY_LIMIT; attempt += 1) {
        try {
            await rename(temporary, file);
            return;
        }
        catch (error) {
            if (!isTransientRenameError(error) || attempt === RENAME_RETRY_LIMIT) {
                renameError = error;
                break;
            }
            await pause(RENAME_RETRY_PAUSE_MS);
        }
    }
    let directError;
    try {
        await writeFile(file, content, 'utf8');
    }
    catch (error) {
        directError = error;
    }
    await dropTempFile(temporary);
    if (directError !== undefined) {
        throw new AggregateError([renameError, directError], `failed to replace "${file}" atomically (${String(renameError)}) or by direct write (${String(directError)})`);
    }
}

/** 打开临时文件刷盘并关闭，确保 rename 前内容已经落到磁盘。 */
async function flushToDisk(path) {
    const handle = await open(path, 'r+');
    try {
        await handle.sync();
    }
    finally {
        await handle.close();
    }
}

/**
 * 原子替换一个 UTF-8 文本文件：先写同目录临时文件并 fsync，再 rename 到目标；
 * rename 无法完成时按上面的降级策略直接覆盖目标文件。
 */
export async function atomicWriteText(file, content) {
    const temporary = `${file}.${process.pid}.${randomUUID()}.tmp`;
    try {
        await writeFile(temporary, content, 'utf8');
        await flushToDisk(temporary);
    }
    catch (error) {
        await dropTempFile(temporary);
        throw error;
    }
    await replaceWithTempFile(temporary, file, content);
}

/** 确保某个文件路径的父目录存在（递归创建）。 */
export async function ensureParentDir(file) {
    await mkdir(dirname(file), { recursive: true });
}

/**
 * 向 JSONL 文件追加一条记录（整文件原子重写，而不是真正的 O_APPEND）。
 * 调用方必须对同一作用域持有 withLock。
 */
export async function appendJsonLine(file, record) {
    await ensureParentDir(file);
    let existing = '';
    try {
        existing = await readFile(file, 'utf8');
    }
    catch {
        // 文件还不存在：从空内容开始。
    }
    await atomicWriteText(file, `${existing}${JSON.stringify(record)}\n`);
}

/**
 * 读取 JSONL 文件并解析为记录数组。
 * 文件不存在 / 读不到时返回空数组；检测到空白或零填充（断电残留）时先隔离再按空处理；
 * 无法解析的行跳过，并通过 onMalformed 回调报告该行文本。
 */
export async function readJsonLines(file, onMalformed) {
    let raw;
    try {
        raw = await readFile(file, 'utf8');
    }
    catch {
        return [];
    }
    if (isZeroFilledContent(raw)) {
        await quarantineZeroFilledFile(file);
        return [];
    }
    const records = [];
    for (const line of raw.split('\n')) {
        const trimmed = line.trim();
        if (trimmed === '')
            continue;
        try {
            records.push(JSON.parse(trimmed));
        }
        catch {
            onMalformed?.(trimmed);
        }
    }
    return records;
}

export { readFileSync, renameSync, writeFileSync };
