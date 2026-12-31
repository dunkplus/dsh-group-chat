/**
 * dev-team-chat 存储原语：原子写 / 进程内锁 / 断电零字节隔离 / Unicode 安全 key。
 *
 * 移植自 @nanmicoder/dsh-agent-teams (MIT) lib/state.js 的通用原语部分，
 * 原版权归 程序员阿江 (Relakkes)；本项目按 MIT 许可证复用并去业务化
 * （去掉 team.json 的任务/运行时控制语义，只保留文件与锁原语）。见 LICENSE。
 */
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { mkdir, open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

/**
 * Whether raw file bytes are empty or zero-filled (`\0`) as left by an unsynced
 * rename interrupted by power loss or OS crash.
 */
export function isZeroFilledContent(raw) {
    if (raw.length === 0)
        return true;
    for (let i = 0; i < raw.length; i += 1) {
        const code = raw.charCodeAt(i);
        if (code !== 0 && code !== 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d && code !== 0xfeff) {
            return false;
        }
    }
    return true;
}
/** Error raised when a state file is completely zero-filled or blank (power-loss signature). */
export class ZeroFilledStateError extends Error {
    name = 'ZeroFilledStateError';
}
/**
 * Quarantine a zero-filled file into `<file>.zero-filled-<ts>` so operators can
 * diagnose a power-loss crash without losing evidence.
 * Non-blank corrupted files are never touched.
 */
export async function quarantineZeroFilledFile(file) {
    try {
        const raw = await readFile(file, 'utf8');
        if (!isZeroFilledContent(raw))
            return undefined;
        const backup = `${file}.zero-filled-${Date.now()}`;
        await rename(file, backup);
        return backup;
    }
    catch {
        return undefined;
    }
}
/** In-process per-scope mutation queues (promise chains). */
const locks = new Map();
/**
 * Serialize mutations of one scope across the whole process.
 * @param key - any mutation scope id (e.g. a mailbox or team path).
 * @param fn - the mutation to run exclusively.
 * @returns the mutation's result.
 */
export async function withLock(key, fn) {
    const previous = locks.get(key) ?? Promise.resolve();
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const tail = previous.then(() => gate);
    locks.set(key, tail);
    await previous;
    try {
        return await fn();
    }
    finally {
        release();
        // Drop this key's queue entry once we are still its tail, so settled
        // scopes do not leave one resolved promise chained forever. A successor
        // that already appended itself owns the map slot; keep its entry.
        if (locks.get(key) === tail)
            locks.delete(key);
    }
}
/** Keys with an in-process lock queue (held or waiting), snapshot for diagnostics. */
export function lockQueueKeys() {
    return [...locks.keys()];
}
/** Longest key emitted before truncating and appending a digest. */
const MAX_KEY_LENGTH = 48;
/** Short stable digest, used to keep otherwise-colliding keys distinct. */
function keyDigest(name) {
    return createHash('sha256').update(name).digest('hex').slice(0, 8);
}
/**
 * Fold a free-form name into a safe path/key segment.
 *
 * Unicode letters and digits survive, so CJK/Cyrillic/Greek names stay
 * distinct and readable; everything else — spaces, punctuation, path
 * separators, control characters — folds to `-`. An ASCII-only whitelist
 * mapped *every* non-Latin name onto one shared fallback, which silently
 * merged their mailboxes (upstream issue #203) — keep the Unicode-aware form.
 *
 * A name with no letters or digits at all (pure emoji or punctuation) cannot
 * yield a readable key, so it gets a digest rather than a shared constant.
 * Over-long names are truncated with a digest appended.
 *
 * @param name - any user-supplied name.
 * @returns a non-empty key safe as a single path segment.
 */
export function sanitizeKey(name) {
    const cleaned = name.normalize('NFC').trim().toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '-')
        .replace(/^-+|-+$/g, '');
    if (cleaned === '')
        return `k-${keyDigest(name)}`;
    const points = [...cleaned];
    if (points.length > MAX_KEY_LENGTH) {
        return `${points.slice(0, MAX_KEY_LENGTH).join('')}-${keyDigest(name)}`;
    }
    return cleaned;
}
/** Rename attempts before falling back to a direct overwrite. */
const ATOMIC_RENAME_RETRIES = 3;
/** Pause between rename attempts, giving a briefly-locking owner time to finish. */
const ATOMIC_RENAME_RETRY_DELAY_MS = 50;
/**
 * Rename error codes worth retrying before the direct-write fallback. On
 * Windows, replacing an existing file whose target is momentarily held open
 * without FILE_SHARE_DELETE surfaces as EPERM (or EACCES/EBUSY variants);
 * EEXIST/ENOTEMPTY cover other "target busy" edge shapes.
 */
const RETRYABLE_RENAME_CODES = new Set(['EPERM', 'EACCES', 'EBUSY', 'EEXIST', 'ENOTEMPTY']);
function isRetryableRenameError(error) {
    return error instanceof Error
        && 'code' in error
        && RETRYABLE_RENAME_CODES.has(error.code ?? '');
}
function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
/**
 * Replace `file` with `content`, preferring an atomic same-directory rename of
 * an already-written temp file.
 *
 * On Windows, `rename(tmp, file)` over an existing target throws EPERM while
 * any other process keeps the target open without FILE_SHARE_DELETE (editors,
 * indexers, antivirus scans, preview panes). By that point the payload has
 * already been fully written to the temp file, so a direct overwrite of the
 * target is a content-equivalent degraded path: retry the rename a few times
 * (transient locks clear quickly), then write the target in place. Every path
 * removes the temp file; when both the atomic rename and the direct write
 * fail, the combined error surfaces as an {@link AggregateError}.
 */
async function replaceFileAtomicOrDirect(temporary, file, content) {
    for (let attempt = 0;; attempt += 1) {
        try {
            await rename(temporary, file);
            return;
        }
        catch (error) {
            if (isRetryableRenameError(error) && attempt < ATOMIC_RENAME_RETRIES) {
                await sleep(ATOMIC_RENAME_RETRY_DELAY_MS);
                continue;
            }
            let fallbackError;
            try {
                await writeFile(file, content, 'utf8');
            }
            catch (writeError) {
                fallbackError = writeError;
            }
            await rm(temporary, { force: true }).catch(() => undefined);
            if (fallbackError !== undefined) {
                throw new AggregateError([error, fallbackError], `failed to replace "${file}" atomically (${String(error)}) or by direct write (${String(fallbackError)})`);
            }
            return;
        }
    }
}
/**
 * Atomically replace one UTF-8 text file from a same-directory temp file
 * (fsync before rename), degrading to a direct overwrite when the atomic
 * rename cannot proceed (see {@link replaceFileAtomicOrDirect}).
 */
export async function atomicWriteText(file, content) {
    const temporary = `${file}.${process.pid}.${randomUUID()}.tmp`;
    try {
        await writeFile(temporary, content, 'utf8');
        const handle = await open(temporary, 'r+');
        try {
            await handle.sync();
        }
        finally {
            await handle.close();
        }
    }
    catch (error) {
        await rm(temporary, { force: true }).catch(() => undefined);
        throw error;
    }
    await replaceFileAtomicOrDirect(temporary, file, content);
}
/** Ensure the parent directory of a file path exists. */
export async function ensureParentDir(file) {
    await mkdir(dirname(file), { recursive: true });
}
/**
 * Append one JSON line to a JSONL file. Caller must hold {@link withLock}
 * for the same scope; content is rewritten atomically to survive crashes.
 */
export async function appendJsonLine(file, record) {
    await ensureParentDir(file);
    let existing = '';
    try {
        existing = await readFile(file, 'utf8');
    }
    catch {
        // first write
    }
    await atomicWriteText(file, `${existing}${JSON.stringify(record)}\n`);
}
/**
 * Read a JSONL file into parsed records. Blank files (power-loss signature)
 * are quarantined and treated as empty; malformed lines are skipped and
 * reported through `onMalformed`.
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
