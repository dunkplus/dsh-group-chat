/**
 * dev-team-chat 只读文件预览与 Git Diff 辅助模块。
 *
 * 职责：为群聊面板的「改动文件内联预览 / Diff 抽屉」提供安全只读能力——
 * 1) resolveWorkspaceFilePath：path.resolve + realpathSync 双重校验，确保目标文件真实位于工作区内
 *    （Windows 大小写归一、拦截 ../ 与绝对路径逃逸、拦截符号链接逃逸），越界抛 status=403 错误；
 * 2) readFilePreview：只读预览文本（上限 256KB，含 NUL 字节判为二进制，超限截断）；
 * 3) readFileDiff：execFile 直调 git diff（绝不经过 shell），无 diff 时标注未跟踪或给出友好提示。
 * 仅使用 Node 内置模块，不写任何文件、不修改仓库状态。
 */
import { execFile } from 'node:child_process';
import { realpathSync, statSync } from 'node:fs';
import { open } from 'node:fs/promises';
import path from 'node:path';

/** execFile 的 Promise 化本地封装：出错时错误对象带上 stdout/stderr，与 Node 的 Promise 化约定一致。 */
function runExecFile(command, args, options) {
    return new Promise((resolve, reject) => {
        execFile(command, args, options, (error, stdout, stderr) => {
            if (error !== null) {
                error.stdout = stdout;
                error.stderr = stderr;
                reject(error);
                return;
            }
            resolve({ stdout, stderr });
        });
    });
}
// native 版 realpath 在 Windows 上会返回磁盘上的真实大小写（JS 版可能保留调用方传入的大小写）。
const realpath = realpathSync.native ?? realpathSync;

/** 敏感目录路径段（小写比对）：版本库元数据、密钥目录、DSH 配置、第三方依赖。 */
const SENSITIVE_DIR_SEGMENTS = new Set(['.git', '.ssh', '.aws', '.gnupg', '.dsh', 'node_modules', '.svn', '.hg']);
/** 敏感扩展名（小写比对）。 */
const SENSITIVE_EXTENSIONS = ['.pem', '.key', '.p12', '.pfx', '.kdbx', '.keystore', '.jks', '.ppk'];
/** 敏感文件名/前缀（小写比对；`id_rsa*`、`id_ed25519*` 按前缀匹配）。 */
const SENSITIVE_BASENAMES = new Set(['.npmrc', '.netrc', 'credentials', '.git-credentials']);
const SENSITIVE_BASENAME_PREFIXES = ['id_rsa', 'id_ed25519'];

/** 文本预览读取上限（字节）。 */
export const MAX_PREVIEW_BYTES = 256 * 1024;
/** git diff 输出上限（字节，对应 execFile 的 maxBuffer）。 */
export const MAX_DIFF_BYTES = 512 * 1024;

/** 预览/路径校验错误：携带 HTTP 状态码（400 缺参 / 403 越界 / 404 不存在）。 */
export class PreviewError extends Error {
    constructor(status, message) {
        super(message);
        this.name = 'PreviewError';
        this.status = status;
    }
}

/**
 * 敏感路径判定（入参为 realpath 归一后的相对工作区 POSIX 路径，小写比较）：
 * 命中 `.env`/`.env.*`（`.env.example` 放行）、密钥扩展名、`id_rsa*`/`id_ed25519*`、
 * `.npmrc`/`.netrc`/`credentials`，以及 `.git`/`.ssh`/`.aws`/`.gnupg`/`.dsh`/`node_modules` 等路径段。
 */
export function isSensitivePreviewPath(relPath) {
    const rel = String(relPath ?? '').replace(/\\/g, '/').toLowerCase();
    const segments = rel.split('/').filter(segment => segment !== '');
    if (segments.some(segment => SENSITIVE_DIR_SEGMENTS.has(segment)))
        return true;
    const base = segments[segments.length - 1] ?? '';
    if (base === '.env' || (base.startsWith('.env.') && base !== '.env.example'))
        return true;
    if (SENSITIVE_EXTENSIONS.some(ext => base.endsWith(ext)))
        return true;
    if (SENSITIVE_BASENAMES.has(base))
        return true;
    return SENSITIVE_BASENAME_PREFIXES.some(prefix => base === prefix || base.startsWith(`${prefix}.`) || base.startsWith(`${prefix}_`));
}

/** 比较路径前的大小写归一（仅 Windows：文件系统大小写不敏感）。 */
function normalizeForCompare(filePath) {
    const resolved = path.resolve(filePath);
    return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/** 判断 target（已归一）是否位于 root 目录内（含 root 本身）。 */
function isWithin(root, target) {
    const rel = path.relative(root, target);
    if (rel === '' || rel === '.')
        return true;
    if (path.isAbsolute(rel))
        return false;
    return rel !== '..' && !rel.startsWith(`..${path.sep}`);
}

/**
 * 校验并解析「工作区内目标文件」。
 * 返回 { workspaceRoot, absPath, relPath, size }：workspaceRoot / absPath 均为 realpath 后的绝对路径，
 * relPath 为相对工作区的 POSIX 风格路径。
 * 缺参抛 400；工作区或文件不存在抛 404；目标越界（词法越界或符号链接逃逸）抛 403。
 */
export function resolveWorkspaceFilePath(workspace, targetPath) {
    const workspaceInput = String(workspace ?? '').trim();
    const targetInput = String(targetPath ?? '').trim();
    if (workspaceInput === '')
        throw new PreviewError(400, '缺少 workspace 参数');
    if (targetInput === '' || targetInput.includes('\0'))
        throw new PreviewError(400, '缺少或非法的 path 参数');

    const lexicalRoot = path.resolve(workspaceInput);
    let workspaceRoot;
    try {
        workspaceRoot = realpath(lexicalRoot);
    }
    catch {
        throw new PreviewError(404, `工作区不存在：${workspaceInput}`);
    }
    const rootCompare = normalizeForCompare(workspaceRoot);

    // 第一层（词法）：按调用方给出的工作区写法解析目标；原始写法与 realpath 规范写法都算合法前缀
    // （Windows 上 8.3 短路径、盘符/目录大小写差异会让两种写法词法不同，但指向同一位置）。
    const lexicalTarget = path.resolve(lexicalRoot, targetInput);
    const lexicalWithin = [lexicalRoot, workspaceRoot]
        .some(root => isWithin(normalizeForCompare(root), normalizeForCompare(lexicalTarget)));

    // 第二层（真实路径，权威校验）：解析符号链接后再判是否位于工作区内，拦截指向工作区外的链接。
    let absPath;
    try {
        absPath = realpath(lexicalTarget);
    }
    catch (error) {
        if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') {
            if (!lexicalWithin)
                throw new PreviewError(403, '路径越界：目标不在工作区内');
            throw new PreviewError(404, `文件不存在：${targetInput}`);
        }
        throw new PreviewError(404, `文件不存在：${targetInput}`);
    }
    if (!lexicalWithin && !isWithin(rootCompare, normalizeForCompare(absPath)))
        throw new PreviewError(403, '路径越界：目标不在工作区内');
    if (!isWithin(rootCompare, normalizeForCompare(absPath)))
        throw new PreviewError(403, '路径越界：符号链接指向工作区外');

    // 敏感文件/目录拦截：在 realpath 归一之后判定，防止借大小写或链接绕过。
    const relPath = path.relative(workspaceRoot, absPath).split(path.sep).join('/');
    if (isSensitivePreviewPath(relPath))
        throw new PreviewError(403, '该文件属于敏感文件（密钥/凭据/依赖目录等），禁止预览');

    let stat;
    try {
        stat = statSync(absPath);
    }
    catch {
        throw new PreviewError(404, `文件不存在：${targetInput}`);
    }
    if (!stat.isFile())
        throw new PreviewError(404, `不是可预览的普通文件：${targetInput}`);

    return { workspaceRoot, absPath, relPath, size: stat.size };
}

/**
 * 只读预览工作区内文件。
 * 二进制（读取窗口内出现 \0 字节）只返回元信息；文本返回内容，超过上限时截断并标 truncated=true。
 */
export async function readFilePreview(workspace, targetPath, { maxBytes = MAX_PREVIEW_BYTES } = {}) {
    const info = resolveWorkspaceFilePath(workspace, targetPath);
    const limit = Math.max(1, Math.floor(Number(maxBytes) || MAX_PREVIEW_BYTES));
    // 多读 1 字节仅为判断是否截断；内容与二进制探测都只看前 limit 字节。
    const toRead = Math.min(info.size, limit + 1);
    const buffer = Buffer.alloc(toRead);
    let bytesRead = 0;
    let handle;
    try {
        handle = await open(info.absPath, 'r');
        if (toRead > 0)
            ({ bytesRead } = await handle.read(buffer, 0, toRead, 0));
    }
    catch (error) {
        if (error instanceof PreviewError)
            throw error;
        throw new PreviewError(404, `文件读取失败：${error?.message ?? error}`);
    }
    finally {
        await handle?.close().catch(() => undefined);
    }
    const viewed = buffer.subarray(0, Math.min(bytesRead, limit));
    if (viewed.includes(0))
        return { ok: true, path: info.relPath, binary: true, size: info.size };
    const content = viewed.toString('utf8');
    return {
        ok: true,
        path: info.relPath,
        binary: false,
        size: info.size,
        truncated: info.size > limit,
        content,
    };
}

/** 取错误输出里的第一行非空文本，避免把整段 stderr 塞进 note。 */
function firstLine(text) {
    const raw = String(text ?? '');
    const line = raw.split(/\r?\n/).map(item => item.trim()).find(item => item !== '');
    return line ?? '';
}

/** 构造 git 全局安全参数前缀：关闭分页并禁用 fsmonitor 钩子（防仓库配置执行外部程序）。 */
function gitSafePrefix() {
    return ['--no-pager', '-c', 'core.fsmonitor=false'];
}
/** git diff 子命令级安全参数：关闭外部 diff / textconv 驱动（必须放在 `diff` 之后，git 全局选项不认）。 */
function gitDiffSafeArgs() {
    return ['--no-ext-diff', '--no-textconv'];
}

/** 清理可能触发外部程序的环境变量。 */
function gitSafeEnv() {
    const env = { ...process.env };
    delete env.GIT_EXTERNAL_DIFF;
    delete env.GIT_DIFF_OPTS;
    delete env.GIT_PAGER;
    return env;
}

/**
 * 只读生成工作区内某文件的未提交改动 Diff（git diff -- <relPath>）。
 * 通过 execFile 直接传参数数组，绝不拼接 shell 命令。
 * 任何 git 不可用 / 非 git 仓库 / 无 diff 的情况都友好返回 { ok: true, path, diff, note? }，不抛错。
 */
export async function readFileDiff(workspace, targetPath, { maxBytes = MAX_DIFF_BYTES } = {}) {
    const info = resolveWorkspaceFilePath(workspace, targetPath);
    const limit = Math.max(1, Math.floor(Number(maxBytes) || MAX_DIFF_BYTES));
    let diff = '';
    try {
        const { stdout } = await runExecFile('git', [...gitSafePrefix(), 'diff', ...gitDiffSafeArgs(), '--', info.relPath], {
            cwd: info.workspaceRoot,
            maxBuffer: limit,
            windowsHide: true,
            env: gitSafeEnv(),
        });
        diff = String(stdout ?? '');
    }
    catch (error) {
        const code = String(error?.code ?? '');
        if (code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') {
            return {
                ok: true,
                path: info.relPath,
                diff: String(error?.stdout ?? ''),
                truncated: true,
                note: `Diff 超过 ${Math.round(limit / 1024)}KB，已截断显示`,
            };
        }
        const stderr = firstLine(error?.stderr);
        const note = code === 'ENOENT'
            ? '未找到 git 命令（git 不可用），无法生成 Diff'
            : `无法生成 Diff：${stderr || String(error?.message ?? error)}`;
        return { ok: true, path: info.relPath, diff: '', note };
    }
    if (diff !== '')
        return { ok: true, path: info.relPath, diff };

    // 空 diff：区分「未被 git 跟踪的新文件」与「已跟踪但没有未提交改动」。
    const untracked = await detectUntracked(info);
    if (untracked === true) {
        return {
            ok: true,
            path: info.relPath,
            diff: '',
            untracked: true,
            note: '文件未被 git 跟踪（新文件），没有可显示的 Diff',
        };
    }
    if (untracked === undefined) {
        return {
            ok: true,
            path: info.relPath,
            diff: '',
            note: '没有可显示的 Diff（git 不可用，或该工作区不是 git 仓库）',
        };
    }
    return {
        ok: true,
        path: info.relPath,
        diff: '',
        untracked: false,
        note: '文件已被 git 跟踪且没有未提交的工作区改动（可能已暂存或已提交）',
    };
}

/** 判断工作区文件是否未被 git 跟踪：true=未跟踪，false=已跟踪，undefined=git 不可用或非仓库。 */
async function detectUntracked(info) {
    try {
        const { stdout } = await runExecFile('git', ['--no-pager', '-c', 'core.fsmonitor=false', 'ls-files', '--', info.relPath], {
            cwd: info.workspaceRoot,
            maxBuffer: 64 * 1024,
            windowsHide: true,
            env: gitSafeEnv(),
        });
        return String(stdout ?? '').trim() === '';
    }
    catch {
        return undefined;
    }
}
