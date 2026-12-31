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
const KEY_LIMIT = 48;
/** 摘要后缀长度（sha256 十六进制前若干位）。 */
const DIGEST_CHARS = 8;
/** 视为「空白」的字符码：NUL、制表、换行、回车、空格与 BOM。 */
const BLANK_CODES = [0x00, 0x09, 0x0a, 0x0d, 0x20, 0xfeff];
/** 原子替换时 rename 可重试的系统错误码（Windows 上目标文件被短时占用）。 */
const TRANSIENT_RENAME_CODES = new Set(['EPERM', 'EACCES', 'EBUSY', 'EEXIST', 'ENOTEMPTY']);
/** rename 最多尝试次数（含首次）。 */
const RENAME_ATTEMPTS = 4;
/** 两次 rename 尝试之间的等待毫秒数。 */
const RENAME_WAIT_MS = 50;
/** 名称折叠时把连续的非字母数字并成单个连字符。 */
const KEY_GAP = /[^\p{L}\p{N}]+/gu;
/** 去掉折叠结果两端的连字符。 */
const KEY_EDGE_DASH = /^-+|-+$/g;

/**
 * 判断一段文本是否完全由空白 / NUL 组成（断电后未落盘的零填充文件特征）。
 * 空字符串也算。
 */
function isZeroFilledContent(raw) {
    return Array.from(raw).every(char => BLANK_CODES.includes(char.codePointAt(0))); }

/** 状态文件内容为空或全零填充时抛出的错误（断电崩溃特征）。 */
class ZeroFilledStateError extends Error {
    constructor(...args) {
        super(...args);
        this.name = 'ZeroFilledStateError'; } }

/**
 * 把空白 / 零填充的文件改名隔离为 `<file>.zero-filled-<时间戳>`，
 * 返回隔离后的路径；文件不是空白内容或任何一步失败时返回 undefined。
 */
async function quarantineZeroFilledFile(file) {
    let body;
    try { body = await readFile(file, 'utf8'); } catch { return undefined; }
    if (!isZeroFilledContent(body)) return undefined;
    const archived = `${file}.zero-filled-${Date.now()}`;
    try { await rename(file, archived); } catch { return undefined; }
    return archived; }

/** 每个写作用域一把「进程内互斥队列」：key → 队尾 promise。 */
const writeQueues = new Map();

/** 造一个需手动放行的闸门 promise（open 后 promise 才落定）。 */
function buildGate() {
    let open;
    const pending = new Promise(done => { open = done; });
    return { open, pending }; }

/**
 * 在同一 key 的互斥队列中执行 work：前一个持锁者的 work 结束前，本次调用不会开始。
 * 返回 work 的返回值 / 异常；work 结束后自动放行下一个等待者。
 */
async function withLock(key, work) {
    const ahead = writeQueues.get(key);
    const gate = buildGate();
    const tail = (ahead ?? Promise.resolve()).then(() => gate.pending);
    writeQueues.set(key, tail);
    await (ahead ?? Promise.resolve());
    try { return await work(); } finally {
        gate.open();
        // 只有自己仍是队尾时才清理，避免误删后来者的队列占位。
        if (writeQueues.get(key) === tail) writeQueues.delete(key); } }

/** 当前仍有持锁或等待者的作用域 key 列表（诊断用）。 */
function lockQueueKeys() {
    return Array.from(writeQueues.keys()); }

/** 取名称的短摘要，用来区分折叠后互相冲突的名字。 */
function digestOf(name) {
    const full = createHash('sha256').update(name).digest('hex');
    return full.slice(0, DIGEST_CHARS); }

/**
 * 把用户提供的名称折叠成可安全用作路径段 / 文件名的 key。
 * 各文字的字母与数字保留（中文、西里尔、希腊文等仍可读且互不混淆），
 * 其余字符（空格、标点、路径分隔符、控制字符）一律并成 `-`。
 * 完全取不出字母数字时用摘要生成 `k-<digest>`；超长时截断并追加摘要。
 */
function sanitizeKey(name) {
    const base = name.normalize('NFC').trim().toLowerCase();
    const folded = base.replace(KEY_GAP, '-').replace(KEY_EDGE_DASH, '');
    if (folded.length === 0) return `k-${digestOf(name)}`;
    const points = Array.from(folded);
    if (points.length <= KEY_LIMIT) return folded;
    const head = points.slice(0, KEY_LIMIT).join('');
    return `${head}-${digestOf(name)}`; }

/** 目标文件被短暂占用（Windows 上 rename 失败）时可重试的错误。 */
function retryableRename(cause) {
    if (!(cause instanceof Error)) return false;
    return typeof cause.code === 'string' && TRANSIENT_RENAME_CODES.has(cause.code); }

/** 删除临时文件，失败忽略（它只是残留物）。 */
async function discardTemporary(path) {
    try { await rm(path, { force: true }); } catch { /* 残留物清理失败可忽略 */ } }

/**
 * 把已写好的临时文件换到目标位置：优先 rename（原子）；
 * rename 遇到可重试的占用错误时等一会儿再试；仍失败或遇到其它错误时，
 * 直接把内容覆盖写入目标文件（降级路径）。临时文件无论如何都会清理；
 * 降级直写也失败时抛出 AggregateError，同时带上 rename 与直写两个错误。
 */
async function moveIntoPlace(temporary, target, content) {
    let moveFailure;
    let attemptsLeft = RENAME_ATTEMPTS - 1;
    for (;;) {
        try { await rename(temporary, target); return; }
        catch (failure) {
            if (!retryableRename(failure) || attemptsLeft === 0) { moveFailure = failure; break; }
            attemptsLeft -= 1;
            await new Promise(done => setTimeout(done, RENAME_WAIT_MS)); } }
    let directFailure;
    try { await writeFile(target, content, 'utf8'); } catch (failure) { directFailure = failure; }
    await discardTemporary(temporary);
    if (directFailure !== undefined) {
        const message = `failed to replace "${target}" atomically (${String(moveFailure)}) or by direct write (${String(directFailure)})`;
        throw new AggregateError([moveFailure, directFailure], message); } }

/** 打开临时文件刷盘并关闭，确保 rename 前内容已经落到磁盘。 */
async function syncToDisk(path) {
    const handle = await open(path, 'r+');
    try { await handle.sync(); } finally { await handle.close(); } }

/**
 * 原子替换一个 UTF-8 文本文件：先写同目录临时文件并 fsync，再 rename 到目标；
 * rename 无法完成时按上面的降级策略直接覆盖目标文件。
 */
async function atomicWriteText(file, content) {
    const staged = `${file}.${process.pid}.${randomUUID()}.tmp`;
    try { await writeFile(staged, content, { encoding: 'utf8' }); await syncToDisk(staged); }
    catch (failure) { await discardTemporary(staged); throw failure; }
    await moveIntoPlace(staged, file, content); }

/** 确保某个文件路径的父目录存在（递归创建）。 */
async function ensureParentDir(file) {
    const folder = dirname(file);
    await mkdir(folder, { recursive: true }); }

/**
 * 向 JSONL 文件追加一条记录（整文件原子重写，而不是真正的 O_APPEND）。
 * 调用方必须对同一作用域持有 withLock。
 */
async function appendJsonLine(file, record) {
    await ensureParentDir(file)
    const previous = await readFile(file, 'utf8').catch(() => '');
    const line = `${JSON.stringify(record)}\n`;
    await atomicWriteText(file, previous + line); }

/**
 * 读取 JSONL 文件并解析为记录数组。
 * 文件不存在 / 读不到时返回空数组；检测到空白或零填充（断电残留）时先隔离再按空处理；
 * 无法解析的行跳过，并通过 onMalformed 回调报告该行文本。
 */
async function readJsonLines(file, onMalformed) {
    let content;
    try { content = await readFile(file, 'utf8'); } catch { return []; }
    if (isZeroFilledContent(content)) {
        await quarantineZeroFilledFile(file)
        return []; }
    const records = []
    for (const chunk of content.split('\n')) {
        const text = chunk.trim();
        if (text.length === 0) continue;
        try { records.push(JSON.parse(text)); } catch { onMalformed?.(text); } }
    return records; }

export {
    isZeroFilledContent,
    ZeroFilledStateError,
    quarantineZeroFilledFile,
    withLock,
    lockQueueKeys,
    sanitizeKey,
    atomicWriteText,
    ensureParentDir,
    appendJsonLine,
    readJsonLines,
    readFileSync,
    renameSync,
    writeFileSync,
};
