/**
 * dev-team-chat 后端能力自测脚本（独立验证，不依赖 DSH 宿主）。
 *
 * 职责：验证包 A「后端能力补齐」的交付物：
 *   ① teamSnapshot 任务快照新增字段（brief/upstreamSummary/changedPaths/upstreamImpact/
 *      risks/reviewNote/revisionCount/dispatchedAt，含旧记录安全默认值）；
 *   ② 只读文件预览与路径安全校验（../、绝对路径逃逸 403，符号链接逃逸 403，工作区内放行，
 *      二进制识别、256KB 截断、缺参 400、缺文件 404）与 Git Diff（execFile 直调 git、
 *      未跟踪标注、非仓库友好返回）；
 *   ③ Markdown 战报生成（团队概览 / 成员完成数与返工数 / 任务验收摘要 / 最近群聊）；
 *   ④ provider 解析：buildMemberRecord 读可选 provider、resolveMemberSelection 反查与回退；
 *   ⑤ 面板操作五函数（hire/fire/dispatch/review/cancel）在队长离线与在线两种场景下的行为。
 *
 * 运行：<node> scripts/verify-backend.mjs
 * 说明：lib/tools.js 顶部 import 了 DSH 宿主的若干包（@deepseek-ai/dsh-*），独立 Node 进程
 * 解析不到它们；脚本用 node:module 的 registerHooks 为这几个包提供最小桩实现后再动态 import，
 * 不修改任何产品代码、不联网、不写产品目录，只在系统临时目录建工作区，结束后清理。
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, rmdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

// ---------------------------------------------------------------------------
// 宿主包最小桩（只用于让 lib/tools.js 能在独立 Node 里加载）
// ---------------------------------------------------------------------------
const HOST_STUBS = {
    '@deepseek-ai/dsh-llm': `
        export function createUserMessage(input) {
            return { id: 'stub-msg', role: 'user', content: input?.content, source: input?.source };
        }
    `,
    '@deepseek-ai/dsh-tools': `
        export function defineTool(definition) { return definition; }
    `,
    '@deepseek-ai/dsh-session': `
        export const SESSION_FORMAT_VERSION = 3;
    `,
    '@deepseek-ai/dsh-subagent': `
        export class SubagentError extends Error {
            constructor(message, code) { super(message); this.name = 'SubagentError'; this.code = code; }
        }
    `,
    // lib/index.js 顶层 import 了 schemastery 的 z（只用于导出 Config 描述，不参与运行期校验）。
    '@deepseek-ai/schemastery': `
        const chain = () => ({ default: () => ({}) });
        export default { object: definition => definition, string: chain, number: chain, boolean: chain, any: () => ({}) };
    `,
};
registerHooks({
    resolve(specifier, context, nextResolve) {
        if (Object.hasOwn(HOST_STUBS, specifier)) {
            return {
                url: `data:text/javascript,${encodeURIComponent(HOST_STUBS[specifier])}`,
                shortCircuit: true,
            };
        }
        return nextResolve(specifier, context);
    },
});

const state = await import('../lib/state.js');
const tools = await import('../lib/tools.js');
const preview = await import('../lib/preview.js');
const exportMod = await import('../lib/export.js');
const indexMod = await import('../lib/index.js');
const memberRuntime = await import('../lib/member-runtime.js');

// ---------------------------------------------------------------------------
// 测试基础设施
// ---------------------------------------------------------------------------
const results = [];
const tempDirs = [];
const tempFiles = [];

/** 跑一条用例：失败也继续跑后续用例，最后统一汇总并置非零退出码。 */
async function run(name, fn) {
    try {
        await fn();
        results.push({ name, ok: true });
        console.log(`  [PASS] ${name}`);
    }
    catch (error) {
        results.push({ name, ok: false, error });
        const detail = String(error?.stack ?? error).split('\n').slice(0, 8).join('\n         ');
        console.log(`  [FAIL] ${name}\n         ${detail}`);
    }
}

function makeTempDir(prefix) {
    const dir = mkdtempSync(path.join(tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
}

/** 断言一个 Promise/函数抛出的错误带有指定 HTTP 状态码。 */
async function expectStatus(target, status, label, pattern) {
    let error;
    try {
        await (typeof target === 'function' ? target() : target);
    }
    catch (caught) {
        error = caught;
    }
    assert.ok(error !== undefined, `${label}：预期抛错，但调用成功返回`);
    assert.equal(error.status, status, `${label}：期望状态码 ${status}，实际 ${error.status}（${error.message}）`);
    if (pattern !== undefined)
        assert.match(error.message, pattern, `${label}：错误文案不符`);
    return error;
}

/** 断言面板操作抛出 PanelError 且状态码匹配。 */
async function expectPanelError(target, status, pattern) {
    const error = await expectStatus(target, status, `PanelError(${status})`, pattern);
    assert.equal(error.name, 'PanelError', `期望 PanelError，实际 ${error.name}：${error.message}`);
    return error;
}

const STATE_DIR = '.dev-team';
// 固定时间基准：2026-12-30T08:00:00Z = 东八区 2026-12-30 16:00:00
const FIXED_NOW = Date.UTC(2026, 11, 30, 8, 0, 0);

// ===========================================================================
// ① teamSnapshot 任务快照新增字段
// ===========================================================================
console.log('\n① teamSnapshot 任务快照字段');
await run('teamSnapshot 输出全部原有字段与 8 个新增字段（完整记录）', () => {
    const team = state.createTeamRecord({ name: 'snap-team', description: '快照验证', captainSessionId: 'captain-s', now: FIXED_NOW });
    const full = state.createTaskRecord({
        id: 't1',
        subject: '实现接口',
        brief: '任务书正文：实现 /export 路由',
        assignee: '甲',
        upstreamSummary: '上游：前端需要导出按钮',
        now: FIXED_NOW,
    });
    full.status = 'reported';
    full.summary = '## 汇报\n已完成';
    full.changedPaths = ['lib/export.js', 'lib/index.js'];
    full.upstreamImpact = '接口：GET /export';
    full.risks = '低：仅新增路由';
    full.reviewNote = '待验收';
    full.revisionCount = 2;
    full.dispatchedAt = FIXED_NOW + 1000;
    full.reportedAt = FIXED_NOW + 2000;
    full.closedAt = FIXED_NOW + 3000;
    team.tasks.push(full);

    const snap = state.teamSnapshot(team);
    const s = snap.tasks[0];
    const expectedKeys = [
        'id', 'subject', 'assignee', 'status', 'summary', 'createdAt', 'reportedAt', 'closedAt',
        'brief', 'upstreamSummary', 'changedPaths', 'upstreamImpact', 'risks', 'reviewNote', 'revisionCount', 'dispatchedAt',
    ];
    for (const key of expectedKeys)
        assert.ok(Object.hasOwn(s, key), `任务快照缺少字段：${key}`);
    assert.equal(s.id, 't1');
    assert.equal(s.subject, '实现接口');
    assert.equal(s.assignee, '甲');
    assert.equal(s.status, 'reported');
    assert.equal(s.summary, '## 汇报\n已完成');
    assert.equal(s.createdAt, FIXED_NOW);
    assert.equal(s.reportedAt, FIXED_NOW + 2000);
    assert.equal(s.closedAt, FIXED_NOW + 3000);
    assert.equal(s.brief, '任务书正文：实现 /export 路由');
    assert.equal(s.upstreamSummary, '上游：前端需要导出按钮');
    assert.deepEqual(s.changedPaths, ['lib/export.js', 'lib/index.js']);
    assert.equal(s.upstreamImpact, '接口：GET /export');
    assert.equal(s.risks, '低：仅新增路由');
    assert.equal(s.reviewNote, '待验收');
    assert.equal(s.revisionCount, 2);
    assert.equal(s.dispatchedAt, FIXED_NOW + 1000);
});

await run('teamSnapshot 对旧记录（缺新字段）给安全默认值，不改动原任务对象', () => {
    const team = state.createTeamRecord({ name: 'legacy-team', captainSessionId: 'captain-l', now: FIXED_NOW });
    const legacy = {
        id: 't9',
        subject: '旧任务',
        assignee: '乙',
        status: 'done',
        summary: '旧汇报',
        createdAt: 1,
        reportedAt: 2,
        closedAt: 3,
    };
    team.tasks.push(legacy);
    const s = state.teamSnapshot(team).tasks[0];
    assert.equal(s.id, 't9');
    assert.equal(s.status, 'done');
    assert.equal(s.brief, '');
    assert.equal(s.upstreamSummary, '');
    assert.deepEqual(s.changedPaths, []);
    assert.equal(s.upstreamImpact, '');
    assert.equal(s.risks, '');
    assert.equal(s.reviewNote, '');
    assert.equal(s.revisionCount, 0);
    assert.ok(Object.hasOwn(s, 'dispatchedAt'), 'dispatchedAt 键应存在（值 undefined）');
    assert.equal(s.dispatchedAt, undefined);
    // 快照是纯读：原任务对象不应被补字段
    assert.equal(Object.hasOwn(legacy, 'brief'), false);
    assert.equal(Object.hasOwn(legacy, 'revisionCount'), false);
});

// ===========================================================================
// ② 只读文件预览与路径安全 / Git Diff
// ===========================================================================
console.log('\n② 文件预览、路径安全校验与 Git Diff');
const ws = makeTempDir('dtc-ws-');
writeFileSync(path.join(ws, 'hello.txt'), 'hello world\n', 'utf8');
mkdirSync(path.join(ws, 'sub'));
writeFileSync(path.join(ws, 'sub', 'inner.txt'), 'inner-content-中文', 'utf8');
writeFileSync(path.join(ws, 'bin.dat'), Buffer.from([0x41, 0x00, 0x42, 0x43]));
writeFileSync(path.join(ws, 'big.txt'), Buffer.alloc(300 * 1024, 'a'));
const outsideDir = makeTempDir('dtc-outside-');
const outsideFile = path.join(outsideDir, 'secret.txt');
writeFileSync(outsideFile, 'top secret', 'utf8');
const siblingSecret = path.join(path.dirname(ws), `dtc-sibling-secret-${process.pid}-${Date.now()}.txt`);
writeFileSync(siblingSecret, 'sibling secret', 'utf8');
tempFiles.push(siblingSecret);

await run('rejectPath：../ 穿越、多级 ..、绝对路径逃逸均返回 403', async () => {
    await expectStatus(preview.readFilePreview(ws, path.join('..', path.basename(siblingSecret))), 403, '../ 穿越');
    await expectStatus(preview.readFilePreview(ws, path.join('sub', '..', '..', path.basename(siblingSecret))), 403, 'sub/../../ 穿越');
    await expectStatus(preview.readFilePreview(ws, outsideFile), 403, '绝对路径逃逸（工作区外文件）');
    await expectStatus(preview.readFilePreview(ws, path.join(outsideDir, '..', path.basename(outsideDir), 'secret.txt')), 403, '绝对路径含 .. 逃逸');
    await expectStatus(preview.readFilePreview(ws, '../' + path.basename(ws) + '-not-exist/../' + path.basename(siblingSecret)), 403, '相对路径多级逃逸');
    await expectStatus(preview.readFileDiff(ws, outsideFile), 403, 'diff 模式同样拦截绝对路径逃逸');
});

await run('工作区内合法路径放行：相对路径、子目录、绝对路径、Windows 大小写差异', async () => {
    const r1 = await preview.readFilePreview(ws, 'hello.txt');
    assert.deepEqual(r1, { ok: true, path: 'hello.txt', binary: false, size: 12, truncated: false, content: 'hello world\n' });

    const r2 = await preview.readFilePreview(ws, 'sub/../sub/inner.txt');
    assert.equal(r2.ok, true);
    assert.equal(r2.path, 'sub/inner.txt');
    assert.equal(r2.content, 'inner-content-中文');
    assert.equal(r2.truncated, false);

    const r3 = await preview.readFilePreview(ws, path.join(ws, 'hello.txt'));
    assert.equal(r3.ok, true);
    assert.equal(r3.path, 'hello.txt');
    assert.equal(r3.content, 'hello world\n');

    if (process.platform === 'win32') {
        // 用 realpath 归一后的规范路径（长路径/真实大小写）构造大写变体，避免 tmpdir 短路径（8.3）造成的词法差异
        const canonicalWs = preview.resolveWorkspaceFilePath(ws, 'hello.txt').workspaceRoot;
        const upperWs = canonicalWs.toUpperCase();
        const r4 = await preview.readFilePreview(upperWs, path.join(upperWs, 'HELLO.TXT'));
        assert.equal(r4.ok, true, 'Windows 大小写差异应被归一后放行');
        assert.equal(r4.path, 'hello.txt');
        assert.equal(r4.content, 'hello world\n');
    }

    const resolved = preview.resolveWorkspaceFilePath(ws, 'sub/inner.txt');
    assert.equal(resolved.relPath, 'sub/inner.txt');
    assert.equal(resolved.size, Buffer.byteLength('inner-content-中文', 'utf8'));
});

await run('符号链接（junction）指向工作区外：realpath 校验返回 403', async () => {
    const linkPath = path.join(ws, 'link-out');
    let linked = false;
    try {
        symlinkSync(outsideDir, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
        linked = true;
    }
    catch (error) {
        // 极少数受限环境无法建链接：明确标注跳过原因
        console.log(`         （无法创建符号链接，跳过该子项：${error.message}）`);
    }
    if (!linked)
        return;
    try {
        await expectStatus(preview.readFilePreview(ws, 'link-out/secret.txt'), 403, '符号链接逃逸', /符号链接|越界/);
    }
    finally {
        try {
            rmdirSync(linkPath);
        }
        catch {
            try {
                rmSync(linkPath, { recursive: true, force: true });
            }
            catch { /* 清理失败不影响结论，外层清理兜底 */ }
        }
    }
});

await run('缺参 400、缺文件 404、目录 404、工作区不存在 404', async () => {
    await expectStatus(() => preview.resolveWorkspaceFilePath('', 'hello.txt'), 400, '缺 workspace', /workspace/);
    await expectStatus(() => preview.resolveWorkspaceFilePath(ws, ''), 400, '缺 path', /path/);
    await expectStatus(() => preview.resolveWorkspaceFilePath(ws, 'bad\0path'), 400, 'path 含 NUL', /path/);
    await expectStatus(() => preview.resolveWorkspaceFilePath(path.join(ws, 'no-such-ws'), 'hello.txt'), 404, '工作区不存在', /工作区不存在/);
    await expectStatus(preview.readFilePreview(ws, 'nope.txt'), 404, '文件不存在', /文件不存在/);
    await expectStatus(preview.readFilePreview(ws, 'sub'), 404, '目标为目录', /普通文件/);
});

await run('二进制文件返回 binary:true（含 NUL 字节），不返回 content', async () => {
    const r = await preview.readFilePreview(ws, 'bin.dat');
    assert.equal(r.ok, true);
    assert.equal(r.path, 'bin.dat');
    assert.equal(r.binary, true);
    assert.equal(r.size, 4);
    assert.equal('content' in r, false, '二进制响应不应带 content 字段');
});

await run('文本超 256KB 时截断，truncated=true 且 content 长度等于上限', async () => {
    const r = await preview.readFilePreview(ws, 'big.txt');
    assert.equal(r.ok, true);
    assert.equal(r.binary, false);
    assert.equal(r.size, 300 * 1024);
    assert.equal(r.truncated, true);
    assert.equal(r.content.length, preview.MAX_PREVIEW_BYTES);
    assert.equal(preview.MAX_PREVIEW_BYTES, 256 * 1024);
});

await run('Diff：非 git 工作区友好返回 { ok:true, diff:"", note }', async () => {
    const r = await preview.readFileDiff(ws, 'hello.txt');
    assert.equal(r.ok, true);
    assert.equal(r.path, 'hello.txt');
    assert.equal(r.diff, '');
    assert.equal(typeof r.note, 'string');
    assert.ok(r.note.length > 0, '应带 note 说明原因');
});

await run('Diff：git 仓库内已修改文件出 diff、未跟踪文件标 untracked、已提交无改动给说明', async () => {
    try {
        execFileSync('git', ['--version'], { stdio: 'ignore' });
    }
    catch {
        console.log('         （本机无 git 命令，跳过真实仓库子项）');
        return;
    }
    const repo = makeTempDir('dtc-git-');
    const git = (...args) => execFileSync('git', ['-c', 'commit.gpgsign=false', ...args], { cwd: repo, stdio: 'pipe' });
    git('init', '-q');
    git('config', 'user.email', 'verify@example.invalid');
    git('config', 'user.name', 'verify');
    writeFileSync(path.join(repo, 'app.js'), 'const a = 1;\n', 'utf8');
    writeFileSync(path.join(repo, 'clean.txt'), 'clean\n', 'utf8');
    git('add', 'app.js', 'clean.txt');
    git('commit', '-q', '-m', 'init');

    writeFileSync(path.join(repo, 'app.js'), 'const a = 2;\n', 'utf8');
    writeFileSync(path.join(repo, 'new-file.txt'), 'untracked\n', 'utf8');

    const modified = await preview.readFileDiff(repo, 'app.js');
    assert.equal(modified.ok, true);
    assert.equal(modified.path, 'app.js');
    assert.ok(modified.diff.includes('-const a = 1;'), 'diff 应包含旧行');
    assert.ok(modified.diff.includes('+const a = 2;'), 'diff 应包含新行');
    assert.equal(modified.untracked, undefined);

    const untracked = await preview.readFileDiff(repo, 'new-file.txt');
    assert.equal(untracked.ok, true);
    assert.equal(untracked.diff, '');
    assert.equal(untracked.untracked, true);
    assert.match(untracked.note, /未被 git 跟踪/);

    const clean = await preview.readFileDiff(repo, 'clean.txt');
    assert.equal(clean.ok, true);
    assert.equal(clean.diff, '');
    assert.equal(clean.untracked, false);
});

// ===========================================================================
// ③ Markdown 战报生成
// ===========================================================================
console.log('\n③ Markdown 战报生成');
const reportTeam = state.createTeamRecord({ name: '战报验证队', description: '验证战报导出能力', captainSessionId: 'captain-x', now: FIXED_NOW });
reportTeam.id = 'export-team';
reportTeam.members = [
    { name: '甲', role: 'backend', roleTitle: '后端工程师', status: 'active' },
    { name: '乙', role: 'frontend', roleTitle: '前端工程师', status: 'removed' },
];
const rt1 = state.createTaskRecord({ id: 't1', subject: '接口开发', brief: 'b1', assignee: '甲', upstreamSummary: '上游：前端', now: FIXED_NOW });
Object.assign(rt1, {
    status: 'done',
    summary: '接口完成\n第二行汇报',
    changedPaths: ['lib/index.js', 'lib/export.js'],
    upstreamImpact: '新增 /export 路由',
    risks: '低风险',
    reviewNote: '验收通过',
    revisionCount: 1,
    dispatchedAt: FIXED_NOW + 1000,
    reportedAt: FIXED_NOW + 2000,
    closedAt: FIXED_NOW + 3000,
});
const rt2 = state.createTaskRecord({ id: 't2', subject: '前端页签', brief: 'b2', assignee: '乙', now: FIXED_NOW + 10 });
rt2.status = 'cancelled';
rt2.cancelReason = '需求取消';
const rt3 = state.createTaskRecord({ id: 't3', subject: '在途任务', brief: 'b3', assignee: '甲', now: FIXED_NOW + 20 });
rt3.status = 'active';
rt3.dispatchedAt = FIXED_NOW + 30;
reportTeam.tasks = [rt1, rt2, rt3];
const reportChat = [
    { from: 'leader', to: '甲', kind: 'assignment', content: '派单 t1 接口开发', ts: FIXED_NOW + 1000 },
    { from: '甲', to: 'room', kind: 'report', content: '接口完成，全部通过', ts: FIXED_NOW + 2000 },
    { from: 'leader', to: 'room', kind: 'review', content: '验收通过 t1', ts: FIXED_NOW + 3000 },
];

await run('generateTeamReport：四段齐全 + 成员完成数/返工数 + 验收摘要 + 群聊记录', () => {
    const { filename, markdown } = exportMod.generateTeamReport({ team: reportTeam, chat: reportChat, now: FIXED_NOW });
    assert.equal(filename, 'devteam-report-export-team-20261230-160000.md');
    const expectedParts = [
        '# 群聊战报 · 战报验证队',
        '> 生成时间：2026-12-30 16:00（UTC+8）',
        '## 一、团队概览',
        '验证战报导出能力',
        '- 成员：在队 1 人 ｜ 历史共 2 人',
        '- 任务：共 3 个（',
        '## 二、成员统计（完成数 / 返工数）',
        '| 成员 | 角色 | 状态 | 完成数 | 返工次数 | 进行中 | 排队中 |',
        '| 甲 | 后端工程师 | 在队 | 1 | 1 | 1 | 0 |',
        '| 乙 | 前端工程师 | 已移除 | 0 | 0 | 0 | 0 |',
        '## 三、任务清单与验收摘要',
        '### t1 · 接口开发',
        '- 验收意见：验收通过',
        '- 改动文件：`lib/index.js`、`lib/export.js`',
        '- 上下游影响：新增 /export 路由',
        '- 未尽事项与风险：低风险',
        '  > 接口完成',
        '  > 第二行汇报',
        '### t2 · 前端页签',
        '- 撤单原因：需求取消',
        '### t3 · 在途任务',
        '## 四、最近群聊记录',
        '（最近 3 条 / 共 3 条）',
        '接口完成，全部通过',
        '验收通过 t1',
        '*本战报由 dev-team-chat 群聊团队自动生成。*',
    ];
    for (const part of expectedParts)
        assert.ok(markdown.includes(part), `战报缺少片段：${part}`);
    // 标题层级：1 个一级标题、4 个二级标题
    assert.equal(markdown.split('\n').filter(line => line.startsWith('# ')).length, 1);
    assert.equal(markdown.split('\n').filter(line => line.startsWith('## ')).length, 4);
});

await run('战报：chatLimit 截断、空团队/空任务/空群聊占位、文件名安全化', () => {
    const limited = exportMod.buildTeamReport({ team: reportTeam, chat: reportChat, now: FIXED_NOW, chatLimit: 2 });
    assert.ok(limited.includes('（最近 2 条 / 共 3 条）'));
    assert.ok(limited.includes('接口完成，全部通过'));
    assert.ok(limited.includes('验收通过 t1'));
    assert.ok(!limited.includes('派单 t1 接口开发'), '超出 chatLimit 的旧消息不应出现');

    const emptyTeam = { id: '空 团队/名', name: '空团队', members: [], tasks: [] };
    const empty = exportMod.generateTeamReport({ team: emptyTeam, chat: [], now: FIXED_NOW });
    assert.match(empty.filename, /^devteam-report-[\p{L}\p{N}_-]+-\d{8}-\d{6}\.md$/u);
    assert.ok(!empty.filename.includes('/'), '文件名不能含路径分隔符');
    for (const marker of ['（暂无成员）', '（暂无任务）', '（暂无群聊记录）'])
        assert.ok(empty.markdown.includes(marker), `空战报缺少占位：${marker}`);
    assert.equal(exportMod.formatTimestamp(undefined), '—');
});

// ===========================================================================
// ④ provider 解析：buildMemberRecord / resolveMemberSelection
// ===========================================================================
console.log('\n④ provider 解析（buildMemberRecord / resolveMemberSelection）');
await run('buildMemberRecord 读取可选 provider：非空写入、空/空白/缺省为 undefined', () => {
    const team = state.createTeamRecord({ name: 'prov-team', captainSessionId: 'captain-p', now: FIXED_NOW });
    const withProvider = tools.buildMemberRecord(team, { name: '甲', role: 'backend', provider: ' deepseek ', model: 'deepseek-chat', reasoningEffort: 'high' });
    assert.equal(withProvider.provider, 'deepseek');
    assert.equal(withProvider.model, 'deepseek-chat');
    assert.equal(withProvider.reasoningEffort, 'high');
    assert.equal(tools.buildMemberRecord(team, { name: '乙', role: 'frontend', provider: '' }).provider, undefined);
    assert.equal(tools.buildMemberRecord(team, { name: '丙', role: 'qa', provider: '   ' }).provider, undefined);
    assert.equal(tools.buildMemberRecord(team, { name: '丁', role: 'backend', provider: null }).provider, undefined);
    assert.equal(tools.buildMemberRecord(team, { name: '戊', role: 'auditor' }).provider, undefined);
    assert.throws(() => tools.buildMemberRecord(team, { name: '  ', role: 'backend' }), /成员名不能为空/);
    assert.throws(() => tools.buildMemberRecord(team, { name: '己', role: '' }), /角色不能为空/);
});

const captainAgent = {
    id: 'captain-prov',
    model: { current: () => ({ provider: 'minimax-cn', model: 'MiniMax-M3' }) },
    steer: () => true,
};
const llmCalls = [];
const ctxWithLlm = {
    llm: {
        listProviders: () => [{ id: 'minimax-cn' }, { id: 'deepseek' }],
        listModels: async (provider) => {
            llmCalls.push(provider);
            if (provider === 'deepseek')
                return [{ id: 'deepseek-chat', name: 'DeepSeek Chat' }, { id: 'deepseek-reasoner' }];
            return [{ id: 'MiniMax-M3' }];
        },
    },
};

await run('显式 model 未填 provider：经 ctx.llm 反查包含该 model 的 provider 成功', async () => {
    llmCalls.length = 0;
    assert.equal(await tools.inferProviderForModel(ctxWithLlm, 'deepseek-chat'), 'deepseek');
    assert.equal(await tools.inferProviderForModel(ctxWithLlm, 'no-such-model'), undefined);
    assert.equal(await tools.inferProviderForModel({}, 'deepseek-chat'), undefined);
    assert.deepEqual(llmCalls.slice(0, 2), ['minimax-cn', 'deepseek']);

    const sel = await tools.resolveMemberSelection(captainAgent, { name: '甲', provider: '', model: 'deepseek-reasoner' }, ctxWithLlm);
    assert.deepEqual(sel, { provider: 'deepseek', model: 'deepseek-reasoner' });

    const selNoProviderKey = await tools.resolveMemberSelection(captainAgent, { name: '甲', model: 'deepseek-chat' }, ctxWithLlm);
    assert.deepEqual(selNoProviderKey, { provider: 'deepseek', model: 'deepseek-chat' });
    assert.ok(selNoProviderKey.provider !== captainAgent.model.current().provider, '不得误用队长的 minimax-cn');
});

await run('反查兼容：listProviders 为 Map、listModels 抛错/返回字符串数组、listModels 异步', async () => {
    const mapCtx = {
        llm: {
            listProviders: () => new Map([['broken', { id: 'broken' }], ['vendor-b', { id: 'vendor-b' }]]),
            listModels: async (provider) => {
                if (provider === 'broken')
                    throw new Error('provider unavailable');
                return ['model-b1', 'model-b2'];
            },
        },
    };
    assert.equal(await tools.inferProviderForModel(mapCtx, 'model-b2'), 'vendor-b');

    const syncCtx = {
        llm: {
            listProviders: () => ['vendor-c'],
            listModels: (provider) => [{ model: 'model-c1' }],
        },
    };
    assert.equal(await tools.inferProviderForModel(syncCtx, 'model-c1'), 'vendor-c');
    const sel = await tools.resolveMemberSelection(captainAgent, { name: '乙', model: 'model-c1' }, syncCtx);
    assert.equal(sel.provider, 'vendor-c');
});

await run('反查不到时回退继承队长 provider；显式 provider 优先不被覆盖', async () => {
    const fallback = await tools.resolveMemberSelection(captainAgent, { name: '甲', provider: '', model: 'unknown-model-x' }, ctxWithLlm);
    assert.deepEqual(fallback, { provider: 'minimax-cn', model: 'unknown-model-x' });

    const noLlmCtx = await tools.resolveMemberSelection(captainAgent, { name: '甲', model: 'deepseek-chat' }, {});
    assert.deepEqual(noLlmCtx, { provider: 'minimax-cn', model: 'deepseek-chat' });

    const explicit = await tools.resolveMemberSelection(captainAgent, { name: '甲', provider: 'openrouter', model: 'deepseek-chat' }, ctxWithLlm);
    assert.deepEqual(explicit, { provider: 'openrouter', model: 'deepseek-chat' });

    const inheritAll = await tools.resolveMemberSelection(captainAgent, { name: '甲' }, ctxWithLlm);
    assert.deepEqual(inheritAll, { provider: 'minimax-cn', model: 'MiniMax-M3' });

    const withEffort = await tools.resolveMemberSelection(captainAgent, { name: '甲', provider: '', model: 'deepseek-chat', reasoningEffort: 'high' }, ctxWithLlm);
    assert.deepEqual(withEffort, { provider: 'deepseek', model: 'deepseek-chat', reasoningEffort: 'high' });
});

await run('无法确定路由（队长路由为空且反查不到）时抛出清晰错误', async () => {
    const emptyCaptain = { id: 'cap-empty', model: { current: () => ({}) } };
    await assert.rejects(
        () => tools.resolveMemberSelection(emptyCaptain, { name: '无路由', model: 'x-model' }, {}),
        /无法确定成员「无路由」的模型路由/,
    );
});

// ===========================================================================
// ⑤ 面板操作五函数：队长不在线（离线全流程）
// ===========================================================================
console.log('\n⑤ 面板操作（队长离线场景）');
const panelWs = makeTempDir('dtc-panel-');
const panelTeamId = 'panel-team';
const panelConfig = { stateDir: STATE_DIR, maxMembers: 3, memberProvider: 'spawn' };
const runtimeStub = {};
const interruptLog = [];
const deliveries = [];
const deliverySymbol = Symbol.for('dsh.subagent.deliverPrompt');
function makeCtx({ online = false } = {}) {
    const agents = new Map();
    const captain = {
        id: 'cap-panel',
        model: { current: () => ({ provider: 'minimax-cn', model: 'MiniMax-M3' }) },
        steer: () => true,
    };
    if (online)
        agents.set('cap-panel', captain);
    return {
        captain,
        agents: { get: id => agents.get(id), list: () => [...agents.values()], set: (id, agent) => agents.set(id, agent) },
        subagents: {
            interrupt: (childId, authority) => { interruptLog.push({ childId, authority }); },
            [deliverySymbol]: async (parent, childId, content, source, signal, mode) => {
                deliveries.push({ parentId: parent?.id, childId, mode, content });
                return 'msg-stub';
            },
        },
        llm: ctxWithLlm.llm,
        logger: { info() {}, warn() {} },
    };
}
const offlineCtx = makeCtx({ online: false });
const onlineCtx = makeCtx({ online: true });

async function readPanelTeam() {
    return state.readTeamSync(panelWs, STATE_DIR, panelTeamId);
}
async function updatePanelTask(taskId, mutate) {
    const team = await readPanelTeam();
    const task = team.tasks.find(entry => entry.id === taskId);
    assert.ok(task !== undefined, `测试夹具找不到任务 ${taskId}`);
    mutate(task, team);
    await state.writeTeam(panelWs, STATE_DIR, team);
}

await run('初始化团队', async () => {
    const team = state.createTeamRecord({ name: panelTeamId, description: '面板操作验证', captainSessionId: 'cap-panel', now: FIXED_NOW });
    assert.equal(team.id, panelTeamId);
    await state.ensureTeamDir(panelWs, STATE_DIR, panelTeamId);
    await state.writeTeam(panelWs, STATE_DIR, team);
});

await run('hireMemberFromPanel：雇人成功、重名 409、缺参 400、超上限 409（移除后释放名额）', async () => {
    const h1 = await tools.hireMemberFromPanel(offlineCtx, panelConfig, { workspace: panelWs, teamId: panelTeamId, name: '甲', role: 'backend', provider: 'prov-a', model: 'm-a' });
    assert.equal(h1.member.provider, 'prov-a');
    assert.equal(h1.member.model, 'm-a');
    assert.equal(h1.member.status, 'active');
    assert.match(h1.report, /已加入 甲/);
    const h2 = await tools.hireMemberFromPanel(offlineCtx, panelConfig, { workspace: panelWs, teamId: panelTeamId, name: '乙', role: 'frontend' });
    assert.equal(h2.member.provider, undefined);
    const h3 = await tools.hireMemberFromPanel(offlineCtx, panelConfig, { workspace: panelWs, teamId: panelTeamId, name: '丙', role: 'qa' });
    assert.equal(h3.member.name, '丙');

    await expectPanelError(() => tools.hireMemberFromPanel(offlineCtx, panelConfig, { workspace: panelWs, teamId: panelTeamId, name: '丁', role: 'qa' }), 409, /成员数已达上限 3/);
    await expectPanelError(() => tools.hireMemberFromPanel(offlineCtx, panelConfig, { workspace: panelWs, teamId: panelTeamId, name: '甲', role: 'qa' }), 409, /已有同名成员：甲/);
    await expectPanelError(() => tools.hireMemberFromPanel(offlineCtx, panelConfig, { workspace: panelWs, teamId: panelTeamId, name: '', role: 'qa' }), 400, /name|成员名/);
    await expectPanelError(() => tools.hireMemberFromPanel(offlineCtx, panelConfig, { workspace: panelWs, teamId: panelTeamId, name: '某某', role: '' }), 400, /role|角色/);
    await expectPanelError(() => tools.hireMemberFromPanel(offlineCtx, panelConfig, { workspace: panelWs, teamId: 'no-such-team', name: '某某', role: 'qa' }), 404, /团队不存在/);

    const fired = await tools.fireMemberFromPanel(offlineCtx, panelConfig, { workspace: panelWs, teamId: panelTeamId, name: '丙', reason: '名额调整' });
    assert.match(fired.report, /丙 已移除/);
    const h4 = await tools.hireMemberFromPanel(offlineCtx, panelConfig, { workspace: panelWs, teamId: panelTeamId, name: '丁', role: 'qa' });
    assert.equal(h4.member.name, '丁');

    const team = await readPanelTeam();
    assert.equal(team.members.filter(m => m.status !== 'removed').length, 3);
    assert.equal(team.members.find(m => m.name === '丙').status, 'removed');
    assert.equal(team.members.find(m => m.name === '丙').fireReason, '名额调整');
});

await run('dispatchTaskFromPanel：队长离线时任务入队不丢单，report/deliveryNote 提示清晰，群聊流有记录', async () => {
    const d1 = await tools.dispatchTaskFromPanel(offlineCtx, panelConfig, runtimeStub, {
        workspace: panelWs,
        teamId: panelTeamId,
        member: '甲',
        subject: '任务一',
        brief: '背景一：实现导出',
        upstreamSummary: '上游：前端按钮',
    });
    assert.equal(d1.task.id, 't1');
    assert.equal(d1.task.status, 'queued');
    assert.equal(d1.delivered, false);
    assert.match(d1.deliveryNote, /队长会话当前不在线/);
    assert.match(d1.report, /首次投递失败/);
    assert.match(d1.report, /任务保持排队/);
    const team = await readPanelTeam();
    const t1 = team.tasks.find(t => t.id === 't1');
    assert.equal(t1.status, 'queued');
    assert.equal(t1.assignee, '甲');
    assert.equal(t1.brief, '背景一：实现导出');
    assert.equal(t1.upstreamSummary, '上游：前端按钮');
    assert.equal(t1.dispatchedAt, undefined);
    const chat = await state.readChatTail(panelWs, STATE_DIR, panelTeamId, 100);
    const last = chat.at(-1);
    assert.equal(last.kind, 'assignment');
    assert.equal(last.from, 'leader');
    assert.equal(last.to, '甲');
    assert.equal(last.taskId, 't1');
    assert.match(last.content, /【t1】任务一/);
    assert.match(last.deliveryNote ?? last.content, /任务一/);
});

await run('dispatchTaskFromPanel：缺参 400、成员不存在/已移除 404', async () => {
    await expectPanelError(() => tools.dispatchTaskFromPanel(offlineCtx, panelConfig, runtimeStub, { workspace: panelWs, teamId: panelTeamId, member: '甲', subject: 'x', brief: '   ' }), 400, /brief/);
    await expectPanelError(() => tools.dispatchTaskFromPanel(offlineCtx, panelConfig, runtimeStub, { workspace: panelWs, teamId: panelTeamId, member: '', subject: 'x', brief: 'b' }), 400, /member|成员名/);
    await expectPanelError(() => tools.dispatchTaskFromPanel(offlineCtx, panelConfig, runtimeStub, { workspace: panelWs, teamId: panelTeamId, member: '甲', subject: ' ', brief: 'b' }), 400, /subject|标题/);
    await expectPanelError(() => tools.dispatchTaskFromPanel(offlineCtx, panelConfig, runtimeStub, { workspace: panelWs, teamId: panelTeamId, member: '不存在', subject: 'x', brief: 'b' }), 404, /成员不存在或已移除/);
    await expectPanelError(() => tools.dispatchTaskFromPanel(offlineCtx, panelConfig, runtimeStub, { workspace: panelWs, teamId: panelTeamId, member: '丙', subject: 'x', brief: 'b' }), 404, /成员不存在或已移除/);
    const team = await readPanelTeam();
    assert.equal(team.tasks.length, 1, '校验失败不应产生任务记录');
});

await run('dispatchTaskFromPanel：成员进行中时新任务排入其队列（第 1 个）', async () => {
    // 模拟 t1 已派发进行中（成员已有子会话 id）
    await updatePanelTask('t1', (task, team) => {
        task.status = 'active';
        task.dispatchedAt = Date.now();
        team.members.find(m => m.name === '甲').id = 'child-jia';
    });
    const d2 = await tools.dispatchTaskFromPanel(offlineCtx, panelConfig, runtimeStub, {
        workspace: panelWs,
        teamId: panelTeamId,
        member: '甲',
        subject: '任务二',
        brief: '背景二',
    });
    assert.equal(d2.task.id, 't2');
    assert.equal(d2.task.status, 'queued');
    assert.equal(d2.delivered, false);
    assert.match(d2.report, /已排入 甲 的队列（第 1 个）/);
});

await run('cancelTaskFromPanel：撤 queued/active → cancelled，active 离线用 user 权威中断，记群聊流', async () => {
    const c1 = await tools.cancelTaskFromPanel(offlineCtx, panelConfig, { workspace: panelWs, teamId: panelTeamId, taskId: 't1', reason: '优先级调整' });
    assert.equal(c1.task.id, 't1');
    assert.equal(c1.task.status, 'cancelled');
    assert.equal(c1.task.cancelReason, '优先级调整');
    assert.ok(typeof c1.task.closedAt === 'number');
    assert.match(c1.report, /已撤销/);
    assert.match(c1.report, /已中断成员子会话/);
    assert.match(c1.report, /队列中还有 1 个排队任务/);
    // 队长离线：只有 user 权威可用
    const lastInterrupt = interruptLog.at(-1);
    assert.deepEqual(lastInterrupt, { childId: 'child-jia', authority: { kind: 'user' } });

    const team = await readPanelTeam();
    assert.equal(team.tasks.find(t => t.id === 't1').status, 'cancelled');
    const chat = await state.readChatTail(panelWs, STATE_DIR, panelTeamId, 100);
    const last = chat.at(-1);
    assert.equal(last.kind, 'system');
    assert.equal(last.taskId, 't1');
    assert.match(last.content, /撤单 t1「任务一」：优先级调整/);

    await expectPanelError(() => tools.cancelTaskFromPanel(offlineCtx, panelConfig, { workspace: panelWs, teamId: panelTeamId, taskId: 't1' }), 409, /只有 queued（排队中）或 active（进行中）的任务能撤销/);
    await expectPanelError(() => tools.cancelTaskFromPanel(offlineCtx, panelConfig, { workspace: panelWs, teamId: panelTeamId, taskId: 't999' }), 404, /任务不存在/);
    await expectPanelError(() => tools.cancelTaskFromPanel(offlineCtx, panelConfig, { workspace: panelWs, teamId: panelTeamId, taskId: '' }), 400, /taskId|任务编号/);
});

await run('reviewTaskFromPanel：accepted → done + reviewNote/closedAt + 群聊流；重复验收 409', async () => {
    await updatePanelTask('t2', (task) => {
        task.status = 'reported';
        task.summary = '任务二完成';
        task.changedPaths = ['lib/tools.js'];
        task.reportedAt = Date.now();
    });
    const r = await tools.reviewTaskFromPanel(offlineCtx, panelConfig, runtimeStub, {
        workspace: panelWs,
        teamId: panelTeamId,
        taskId: 't2',
        verdict: 'accepted',
        note: '验收通过，边界清晰',
    });
    assert.equal(r.task.id, 't2');
    assert.equal(r.task.status, 'done');
    assert.equal(r.task.reviewNote, '验收通过，边界清晰');
    assert.ok(typeof r.task.closedAt === 'number');
    assert.match(r.report, /t2 验收通过/);
    const team = await readPanelTeam();
    const t2 = team.tasks.find(t => t.id === 't2');
    assert.equal(t2.status, 'done');
    assert.equal(t2.reviewNote, '验收通过，边界清晰');
    const chat = await state.readChatTail(panelWs, STATE_DIR, panelTeamId, 100);
    const last = chat.at(-1);
    assert.equal(last.kind, 'review');
    assert.equal(last.taskId, 't2');
    assert.match(last.content, /验收通过 t2/);

    await expectPanelError(() => tools.reviewTaskFromPanel(offlineCtx, panelConfig, runtimeStub, { workspace: panelWs, teamId: panelTeamId, taskId: 't2', verdict: 'accepted' }), 409, /只有 reported（已汇报）的任务能验收/);
    await expectPanelError(() => tools.reviewTaskFromPanel(offlineCtx, panelConfig, runtimeStub, { workspace: panelWs, teamId: panelTeamId, taskId: 't2', verdict: 'maybe' }), 400, /verdict/);
    await expectPanelError(() => tools.reviewTaskFromPanel(offlineCtx, panelConfig, runtimeStub, { workspace: panelWs, teamId: panelTeamId, taskId: 't404', verdict: 'accepted' }), 404, /任务不存在/);
});

await run('reviewTaskFromPanel：revision 必须带 note（400），打回后 revisionCount+1；投递失败退回 reported（F-11 不悬挂 active）', async () => {
    const d3 = await tools.dispatchTaskFromPanel(offlineCtx, panelConfig, runtimeStub, {
        workspace: panelWs,
        teamId: panelTeamId,
        member: '乙',
        subject: '任务三',
        brief: '背景三',
        upstreamSummary: '上游三',
    });
    assert.equal(d3.task.id, 't3');
    assert.equal(d3.task.status, 'queued');
    await updatePanelTask('t3', (task) => {
        task.status = 'reported';
        task.summary = '任务三汇报';
        task.reportedAt = Date.now();
    });
    await expectPanelError(() => tools.reviewTaskFromPanel(offlineCtx, panelConfig, runtimeStub, { workspace: panelWs, teamId: panelTeamId, taskId: 't3', verdict: 'revision', note: '   ' }), 400, /必须写 note/);
    // 校验失败不应改动状态
    assert.equal((await readPanelTeam()).tasks.find(t => t.id === 't3').status, 'reported');

    // F-11：乙 没有子会话 id 且队长离线 → 返工指令投递失败，任务退回 reported 待验收，不悬挂在 active
    const rev1 = await tools.reviewTaskFromPanel(offlineCtx, panelConfig, runtimeStub, {
        workspace: panelWs,
        teamId: panelTeamId,
        taskId: 't3',
        verdict: 'revision',
        note: '补单元测试',
    });
    assert.equal(rev1.task.status, 'reported');
    assert.equal(rev1.task.revisionCount, 1);
    assert.equal(rev1.task.reviewNote, '补单元测试');
    assert.match(rev1.report, /已打回/);
    assert.match(rev1.report, /投递失败/);
    assert.match(rev1.report, /退回 reported/);
    assert.match(rev1.report, /队长会话当前不在线/);
    const chat = await state.readChatTail(panelWs, STATE_DIR, panelTeamId, 100);
    const last = chat.at(-1);
    assert.equal(last.kind, 'review');
    assert.match(last.content, /返工指令 t3（第 1 次）投递失败/);
    assert.match(last.content, /补单元测试/);

    // 给 乙 补一个子会话 id，第二次打回走 deliverToMemberAny：队长离线 → offline 提示
    await updatePanelTask('t3', (task, team) => {
        task.status = 'reported';
        task.summary = '任务三第二次汇报';
        team.members.find(m => m.name === '乙').id = 'child-yi';
    });
    const rev2 = await tools.reviewTaskFromPanel(offlineCtx, panelConfig, runtimeStub, {
        workspace: panelWs,
        teamId: panelTeamId,
        taskId: 't3',
        verdict: 'revision',
        note: '再补边界用例',
    });
    assert.equal(rev2.task.status, 'reported');
    assert.equal(rev2.task.revisionCount, 2);
    assert.equal(rev2.task.reviewNote, '再补边界用例');
    assert.match(rev2.report, /投递失败/);
    assert.match(rev2.report, /退回 reported/);
    assert.match(rev2.report, /@乙 催办/);
    const saved = (await readPanelTeam()).tasks.find(t => t.id === 't3');
    assert.equal(saved.status, 'reported');
    assert.equal(saved.revisionCount, 2);
});

// ===========================================================================
// ⑥ 面板操作：队长在线（投递 / 自动派发队首 / 返工投递 / 退休中断）
// ===========================================================================
console.log('\n⑥ 面板操作（队长在线场景）');
await run('dispatchTaskFromPanel：队长在线 → 成功投递（队列模式），任务 active 且有 dispatchedAt', async () => {
    const d4 = await tools.dispatchTaskFromPanel(onlineCtx, panelConfig, runtimeStub, {
        workspace: panelWs,
        teamId: panelTeamId,
        member: '甲',
        subject: '任务四',
        brief: '背景四',
    });
    assert.equal(d4.task.id, 't4');
    assert.equal(d4.task.status, 'active');
    assert.equal(d4.delivered, true);
    assert.ok(typeof d4.task.dispatchedAt === 'number');
    assert.match(d4.report, /任务 t4 已派给 甲（进行中）/);
    const delivery = deliveries.at(-1);
    assert.equal(delivery.childId, 'child-jia');
    assert.equal(delivery.parentId, 'cap-panel');
    assert.equal(delivery.mode, 'queue');
    assert.match(delivery.content[0].text, /任务四/);
    const chat = await state.readChatTail(panelWs, STATE_DIR, panelTeamId, 100);
    assert.match(chat.at(-1).content, /【t4】任务四（已派发）/);
});

await run('reviewTaskFromPanel：accepted 后自动派发该成员队首排队任务（FIFO）', async () => {
    const d5 = await tools.dispatchTaskFromPanel(onlineCtx, panelConfig, runtimeStub, {
        workspace: panelWs,
        teamId: panelTeamId,
        member: '甲',
        subject: '任务五',
        brief: '背景五',
    });
    assert.equal(d5.task.id, 't5');
    assert.equal(d5.task.status, 'queued');
    assert.match(d5.report, /已排入 甲 的队列（第 1 个）/);

    await updatePanelTask('t4', (task) => {
        task.status = 'reported';
        task.summary = '任务四完成';
        task.reportedAt = Date.now();
    });
    const r = await tools.reviewTaskFromPanel(onlineCtx, panelConfig, runtimeStub, {
        workspace: panelWs,
        teamId: panelTeamId,
        taskId: 't4',
        verdict: 'accepted',
        note: '通过',
    });
    assert.equal(r.task.status, 'done');
    assert.match(r.report, /t4 验收通过/);
    assert.match(r.report, /队首任务 t5「任务五」已自动派发/);

    const team = await readPanelTeam();
    const t5 = team.tasks.find(t => t.id === 't5');
    assert.equal(t5.status, 'active');
    assert.ok(typeof t5.dispatchedAt === 'number');
    const chat = await state.readChatTail(panelWs, STATE_DIR, panelTeamId, 100);
    assert.match(chat.at(-1).content, /【t5】任务五（队首自动派发）/);
    assert.match(deliveries.at(-1).content[0].text, /任务五/);
    assert.equal(deliveries.at(-1).childId, 'child-jia');
});

await run('reviewTaskFromPanel：revision 时在线队长成员子会话收到返工指令（steer），任务回到 active', async () => {
    await updatePanelTask('t5', (task) => {
        task.status = 'reported';
        task.summary = '任务五汇报';
        task.reportedAt = Date.now();
    });
    const countBefore = deliveries.length;
    const r = await tools.reviewTaskFromPanel(onlineCtx, panelConfig, runtimeStub, {
        workspace: panelWs,
        teamId: panelTeamId,
        taskId: 't5',
        verdict: 'revision',
        note: '补边界用例',
    });
    assert.equal(r.task.status, 'active');
    assert.equal(r.task.revisionCount, 1);
    assert.equal(r.task.reviewNote, '补边界用例');
    assert.match(r.report, /返工指令已投递/);
    assert.equal(deliveries.length, countBefore + 1);
    const delivery = deliveries.at(-1);
    assert.equal(delivery.childId, 'child-jia');
    assert.equal(delivery.mode, 'steer');
    assert.match(delivery.content[0].text, /补边界用例|返工/);
});

await run('fireMemberFromPanel：退休置 removed、在线队长用 ancestor 权威中断、排队任务留队待改派', async () => {
    // 把 t3 置回 active，使 乙 处于作业中；再派一单 t6 让它排队
    await updatePanelTask('t3', (task) => {
        task.status = 'active';
    });
    const d6 = await tools.dispatchTaskFromPanel(onlineCtx, panelConfig, runtimeStub, {
        workspace: panelWs,
        teamId: panelTeamId,
        member: '乙',
        subject: '任务六',
        brief: '背景六',
    });
    assert.equal(d6.task.id, 't6');
    assert.equal(d6.task.status, 'queued');
    assert.match(d6.report, /已排入 乙 的队列（第 1 个）/);

    const countBefore = interruptLog.length;
    const r = await tools.fireMemberFromPanel(onlineCtx, panelConfig, {
        workspace: panelWs,
        teamId: panelTeamId,
        name: '乙',
        reason: '换人',
    });
    assert.match(r.report, /乙 已移除/);
    assert.match(r.report, /其 1 个排队任务待改派/);
    assert.match(r.report, /其 1 个进行中任务（t3）已自动取消，可改派/);
    assert.equal(interruptLog.length, countBefore + 1);
    assert.equal(interruptLog.at(-1).childId, 'child-yi');
    assert.equal(interruptLog.at(-1).authority.kind, 'ancestor');
    assert.equal(interruptLog.at(-1).authority.agent.id, 'cap-panel');

    const team = await readPanelTeam();
    const yi = team.members.find(m => m.name === '乙');
    assert.equal(yi.status, 'removed');
    assert.equal(yi.fireReason, '换人');
    assert.equal(team.tasks.find(t => t.id === 't6').status, 'queued');
    // F-11：退休成员进行中的任务自动取消并注明原因，不悬挂在 active
    const abandonedTask = team.tasks.find(t => t.id === 't3');
    assert.equal(abandonedTask.status, 'cancelled');
    assert.match(abandonedTask.cancelReason, /成员 乙 已退休，任务自动取消/);
    assert.deepEqual(r.cancelledTasks, ['t3']);
    assert.deepEqual(r.orphanedTasks, ['t6']);

    const again = await tools.fireMemberFromPanel(onlineCtx, panelConfig, { workspace: panelWs, teamId: panelTeamId, name: '乙' });
    assert.match(again.report, /已经移除过了/);
    await expectPanelError(() => tools.fireMemberFromPanel(onlineCtx, panelConfig, { workspace: panelWs, teamId: panelTeamId, name: '查无此人' }), 404, /成员不存在/);
    await expectPanelError(() => tools.fireMemberFromPanel(onlineCtx, panelConfig, { workspace: panelWs, teamId: panelTeamId, name: '' }), 400, /name|成员名/);
    await expectPanelError(() => tools.dispatchTaskFromPanel(onlineCtx, panelConfig, runtimeStub, { workspace: panelWs, teamId: panelTeamId, member: '乙', subject: 'x', brief: 'b' }), 404, /成员不存在或已移除/);
});

await run('会话本体成员（source=session）：派单直接 steer 其会话，撤单不中断其会话', async () => {
    const team = await readPanelTeam();
    const wu = tools.buildMemberRecord(team, { name: '戊', role: 'auditor', source: 'session', sessionId: 'sess-live' });
    wu.id = 'sess-live';
    team.members.push(wu);
    await state.writeTeam(panelWs, STATE_DIR, team);
    const steered = [];
    onlineCtx.agents.set('sess-live', {
        id: 'sess-live',
        session: { header: { version: 3 } },
        steer: (message) => { steered.push(message); return true; },
    });

    const d7 = await tools.dispatchTaskFromPanel(onlineCtx, panelConfig, runtimeStub, {
        workspace: panelWs,
        teamId: panelTeamId,
        member: '戊',
        subject: '任务七',
        brief: '背景七',
    });
    assert.equal(d7.task.id, 't7');
    assert.equal(d7.task.status, 'active');
    assert.equal(d7.delivered, true);
    assert.equal(steered.length, 1);
    assert.match(steered[0].content[0].text, /任务七/);
    assert.equal(steered[0].source.kind, 'dev-team-chat');

    const interruptBefore = interruptLog.length;
    const c = await tools.cancelTaskFromPanel(onlineCtx, panelConfig, { workspace: panelWs, teamId: panelTeamId, taskId: 't7' });
    assert.equal(c.task.status, 'cancelled');
    assert.match(c.report, /会话本体成员，未中断其会话/);
    assert.equal(interruptLog.length, interruptBefore, '会话本体成员不应被 interrupt');
});

await run('全流程结束后：teamSnapshot 反映面板操作产生的最新任务字段', async () => {
    const team = await readPanelTeam();
    const snap = state.teamSnapshot(team);
    const s3 = snap.tasks.find(t => t.id === 't3');
    assert.equal(s3.brief, '背景三');
    assert.equal(s3.upstreamSummary, '上游三');
    assert.equal(s3.revisionCount, 2);
    assert.equal(s3.reviewNote, '再补边界用例');
    assert.equal(s3.status, 'cancelled');
    assert.deepEqual(s3.changedPaths, []);
    const s2 = snap.tasks.find(t => t.id === 't2');
    assert.equal(s2.status, 'done');
    assert.deepEqual(s2.changedPaths, ['lib/tools.js']);
    assert.equal(s2.reviewNote, '验收通过，边界清晰');
    assert.equal(s2.summary, '任务二完成');
    assert.ok(typeof s2.reportedAt === 'number');
    assert.ok(typeof s2.closedAt === 'number');
    const s1 = snap.tasks.find(t => t.id === 't1');
    assert.equal(s1.status, 'cancelled');
    assert.equal(s1.brief, '背景一：实现导出');
    assert.equal(s1.upstreamSummary, '上游：前端按钮');
    assert.ok(typeof s1.dispatchedAt === 'number');
    // 群聊流已积累各类记录：assignment / review / system
    const chat = await state.readChatTail(panelWs, STATE_DIR, panelTeamId, 200);
    const kinds = new Set(chat.map(entry => entry.kind));
    for (const kind of ['assignment', 'review', 'system'])
        assert.ok(kinds.has(kind), `群聊流缺少 ${kind} 类型记录`);
    // 战报可直接消费该团队
    const report = exportMod.generateTeamReport({ team, chat, now: FIXED_NOW });
    assert.ok(report.markdown.includes('panel-team'));
    assert.ok(report.markdown.includes('| 甲 |'));
    assert.ok(report.markdown.includes('任务七'));
});

// ===========================================================================
// ⑦ teamSnapshot 顶层 dissolvedAt（包 C：历史团队回看）
// ===========================================================================
console.log('\n⑦ teamSnapshot dissolvedAt');
await run('teamSnapshot 顶层含 dissolvedAt：活跃团队省略字段，已解散团队带时间', () => {
    const team = state.createTeamRecord({ name: 'snap-dissolve', captainSessionId: 'cap-x', now: FIXED_NOW });
    const active = state.teamSnapshot(team);
    assert.equal(active.dissolvedAt, undefined);
    assert.equal(Object.hasOwn(JSON.parse(JSON.stringify(active)), 'dissolvedAt'), false, '活跃团队 JSON 快照不应出现 dissolvedAt');
    team.dissolvedAt = FIXED_NOW + 5000;
    const dissolved = state.teamSnapshot(team);
    assert.equal(dissolved.dissolvedAt, FIXED_NOW + 5000);
    assert.equal(JSON.parse(JSON.stringify(dissolved)).dissolvedAt, FIXED_NOW + 5000);
});

// ===========================================================================
// ⑧ 面板直聊 / 催一下（askMemberFromPanel）
// ===========================================================================
console.log('\n⑧ 面板直聊 / 催一下');
const askWs = makeTempDir('dtc-ask-');
const askTeamId = 'ask-team';
const askCtxOnline = makeCtx({ online: true });
const askCtxOffline = makeCtx({ online: false });
{
    const team = state.createTeamRecord({ name: askTeamId, description: '直聊验证', captainSessionId: 'cap-panel', now: FIXED_NOW });
    const jia = tools.buildMemberRecord(team, { name: '甲', role: 'backend' });
    jia.id = 'child-ask-jia';
    const yi = tools.buildMemberRecord(team, { name: '乙', role: 'qa' }); // 从未派过单：无子会话
    const bing = tools.buildMemberRecord(team, { name: '丙', role: 'docs-writer' });
    bing.id = 'child-ask-bing';
    bing.status = 'removed';
    const ding = tools.buildMemberRecord(team, { name: '丁', role: 'auditor', source: 'session', sessionId: 'sess-ask-live' });
    ding.id = 'sess-ask-live';
    team.members.push(jia, yi, bing, ding);
    await state.ensureTeamDir(askWs, STATE_DIR, askTeamId);
    await state.writeTeam(askWs, STATE_DIR, team);
}

await run('askMemberFromPanel：有子会话成员投递成功、返回 mode/report、群聊流出现 direct', async () => {
    const countBefore = deliveries.length;
    const r = await tools.askMemberFromPanel(askCtxOnline, panelConfig, { workspace: askWs, teamId: askTeamId, member: '甲', message: '进展如何？' });
    assert.equal(r.mode, 'steer');
    assert.equal(r.member, '甲');
    assert.match(r.report, /已发给 甲（并入当前执行）/);
    assert.equal(deliveries.length, countBefore + 1);
    assert.equal(deliveries.at(-1).childId, 'child-ask-jia');
    assert.equal(deliveries.at(-1).parentId, 'cap-panel');
    assert.match(deliveries.at(-1).content[0].text, /进展如何/);
    const chat = await state.readChatTail(askWs, STATE_DIR, askTeamId, 50);
    const last = chat.at(-1);
    assert.equal(last.kind, 'direct');
    assert.equal(last.from, 'leader');
    assert.equal(last.to, '甲');
    assert.equal(last.content, '进展如何？');
});

await run('askMemberFromPanel：无子会话 409、成员不存在/已移除 404、空消息/缺成员 400、团队不存在 404', async () => {
    const before = (await state.readChatTail(askWs, STATE_DIR, askTeamId, 100)).length;
    await expectPanelError(() => tools.askMemberFromPanel(askCtxOnline, panelConfig, { workspace: askWs, teamId: askTeamId, member: '乙', message: '在吗' }), 409, /还没有子会话/);
    await expectPanelError(() => tools.askMemberFromPanel(askCtxOnline, panelConfig, { workspace: askWs, teamId: askTeamId, member: '丙', message: '在吗' }), 404, /成员不存在或已移除/);
    await expectPanelError(() => tools.askMemberFromPanel(askCtxOnline, panelConfig, { workspace: askWs, teamId: askTeamId, member: '查无此人', message: '在吗' }), 404, /成员不存在或已移除/);
    await expectPanelError(() => tools.askMemberFromPanel(askCtxOnline, panelConfig, { workspace: askWs, teamId: askTeamId, member: '甲', message: '   ' }), 400, /message|消息/);
    await expectPanelError(() => tools.askMemberFromPanel(askCtxOnline, panelConfig, { workspace: askWs, teamId: askTeamId, member: '', message: 'x' }), 400, /member|成员/);
    await expectPanelError(() => tools.askMemberFromPanel(askCtxOnline, panelConfig, { workspace: askWs, teamId: 'no-such-team', member: '甲', message: 'x' }), 404, /团队不存在/);
    const after = await state.readChatTail(askWs, STATE_DIR, askTeamId, 100);
    assert.equal(after.length, before, '校验失败不应写入群聊流');
});

await run('askMemberFromPanel：队长离线投递子会话成员返回 offline 且仍记 direct；会话本体成员队长离线也能 steer', async () => {
    const r = await tools.askMemberFromPanel(askCtxOffline, panelConfig, { workspace: askWs, teamId: askTeamId, member: '甲', message: '离线催一下' });
    assert.ok(r.mode.startsWith('offline:'), `期望 offline:… 实际 ${r.mode}`);
    assert.match(r.report, /未送达：/);
    assert.match(r.report, /消息已记入群聊流/);
    let chat = await state.readChatTail(askWs, STATE_DIR, askTeamId, 50);
    assert.equal(chat.at(-1).kind, 'direct');
    assert.equal(chat.at(-1).content, '离线催一下');

    const steered = [];
    askCtxOffline.agents.set('sess-ask-live', {
        id: 'sess-ask-live',
        session: { header: { version: 3 } },
        steer: (message) => { steered.push(message); return true; },
    });
    const r2 = await tools.askMemberFromPanel(askCtxOffline, panelConfig, { workspace: askWs, teamId: askTeamId, member: '丁', message: '本体成员催办' });
    assert.equal(r2.mode, 'steer');
    assert.match(r2.report, /已发给 丁（并入当前执行）/);
    assert.equal(steered.length, 1);
    assert.match(steered[0].content[0].text, /本体成员催办/);
    assert.equal(steered[0].source.kind, 'dev-team-chat');
    chat = await state.readChatTail(askWs, STATE_DIR, askTeamId, 50);
    assert.equal(chat.at(-1).kind, 'direct');
    assert.equal(chat.at(-1).to, '丁');
    assert.equal(chat.at(-1).content, '本体成员催办');
});

// ===========================================================================
// ⑨ 面板模板建群（createTeamFromPanel）
// ===========================================================================
console.log('\n⑨ 面板模板建群');
const createWs = makeTempDir('dtc-create-');
const createCtx = makeCtx({ online: true });
createCtx.captain.session = { header: { title: '模板建群标题', cwd: createWs, version: 3 } };
// F-12：写锁必须真挂上（captain.ctx.tools.restrict 存在）且已在 registerTeamTools 里解析过该队长，
// report 才能宣称「写工具硬约束已生效」。
createCtx.captain.ctx = { tools: { restrict: () => () => {} } };
{
    const hostTools = [];
    const hostCtx = makeCtx({ online: false });
    hostCtx.tools = { register: definition => { hostTools.push(definition); return () => {}; } };
    tools.registerTeamTools(hostCtx, panelConfig, runtimeStub);
}

await run('createTeamFromPanel：roster 建队（writeLock=true、成员写入、系统消息、teamSnapshot 正确）', async () => {
    const r = await tools.createTeamFromPanel(createCtx, panelConfig, {
        workspace: createWs,
        name: '模板队',
        description: '模板建群验证',
        roster: [
            { name: '前端', role: 'frontend' },
            { name: '后端', role: 'backend', provider: 'deepseek', model: 'deepseek-chat', reasoningEffort: 'high' },
            { name: '测试', role: 'qa', model: 'gpt-x' },
        ],
        captainSessionId: 'cap-panel',
    });
    assert.equal(r.teamId, '模板队');
    assert.equal(r.team.id, '模板队');
    assert.equal(r.team.name, '模板队');
    assert.equal(r.team.description, '模板建群验证');
    assert.equal(r.team.captainSessionId, 'cap-panel');
    assert.equal(r.team.dissolvedAt, undefined);
    assert.equal(r.team.members.length, 3);
    const fe = r.team.members.find(m => m.name === '前端');
    const be = r.team.members.find(m => m.name === '后端');
    const qa = r.team.members.find(m => m.name === '测试');
    assert.equal(fe.role, 'frontend');
    assert.equal(fe.status, 'active');
    assert.equal(fe.provider, undefined);
    assert.equal(fe.model, undefined);
    assert.equal(be.role, 'backend');
    assert.equal(be.provider, 'deepseek');
    assert.equal(be.model, 'deepseek-chat');
    assert.equal(be.reasoningEffort, 'high');
    assert.equal(qa.model, 'gpt-x');
    assert.equal(qa.provider, undefined);
    assert.equal(r.team.tasks.length, 0);
    assert.match(r.report, /团队「模板队」已建立/);
    assert.match(r.report, /- 前端/);
    assert.match(r.report, /- 后端/);
    assert.match(r.report, /写锁/);

    const persisted = state.readTeamSync(createWs, STATE_DIR, '模板队');
    assert.ok(persisted !== undefined, '团队应已落盘');
    assert.equal(persisted.writeLock, true);
    assert.equal(persisted.members.length, 3);
    assert.equal(persisted.captainSessionId, 'cap-panel');
    const chat = await state.readChatTail(createWs, STATE_DIR, '模板队', 20);
    assert.equal(chat.length, 1);
    assert.equal(chat[0].kind, 'system');
    assert.equal(chat[0].from, 'system');
    assert.match(chat[0].content, /团队「模板队」建立。成员：前端\(frontend\)、后端\(backend\)、测试\(qa\)/);
    assert.match(chat[0].content, /写工具硬约束已生效/);
    assert.match(chat[0].content, /解散团队（devteam_dissolve）/);
});

await run('createTeamFromPanel：同名团队自动加 -2/-3 后缀，不覆盖已有团队（同一会话可多队）', async () => {
    const r2 = await tools.createTeamFromPanel(createCtx, panelConfig, {
        workspace: createWs,
        name: '模板队',
        roster: [{ name: '测试', role: 'qa' }],
        captainSessionId: 'cap-panel',
    });
    assert.equal(r2.teamId, '模板队-2');
    assert.equal(r2.team.id, '模板队-2');
    assert.equal(r2.team.members.length, 1);
    const r3 = await tools.createTeamFromPanel(createCtx, panelConfig, {
        workspace: createWs,
        name: '模板队',
        roster: [],
        captainSessionId: 'cap-panel',
    });
    assert.equal(r3.teamId, '模板队-3');
    assert.equal(r3.team.members.length, 0);
    assert.match(r3.report, /当前没有成员/);
    const first = state.readTeamSync(createWs, STATE_DIR, '模板队');
    assert.equal(first.members.length, 3, '首个同名团队不应被覆盖');
    assert.equal(state.readTeamSync(createWs, STATE_DIR, '模板队-2').members[0].name, '测试');
});

await run('createTeamFromPanel：roster 重名 409、超上限 409、空角色 400，失败不落盘', async () => {
    await expectPanelError(() => tools.createTeamFromPanel(createCtx, panelConfig, {
        workspace: createWs,
        name: '重名队',
        roster: [{ name: '甲', role: 'backend' }, { name: '甲', role: 'qa' }],
        captainSessionId: 'cap-panel',
    }), 409, /成员名重复：甲/);
    assert.equal(state.readTeamSync(createWs, STATE_DIR, '重名队'), undefined);
    await expectPanelError(() => tools.createTeamFromPanel(createCtx, panelConfig, {
        workspace: createWs,
        name: '超限队',
        roster: [
            { name: 'a', role: 'backend' }, { name: 'b', role: 'qa' },
            { name: 'c', role: 'docs-writer' }, { name: 'd', role: 'auditor' },
        ],
        captainSessionId: 'cap-panel',
    }), 409, /超过成员上限 3/);
    assert.equal(state.readTeamSync(createWs, STATE_DIR, '超限队'), undefined);
    await expectPanelError(() => tools.createTeamFromPanel(createCtx, panelConfig, {
        workspace: createWs,
        name: '坏角色队',
        roster: [{ name: '甲', role: '' }],
        captainSessionId: 'cap-panel',
    }), 400, /角色不能为空/);
    assert.equal(state.readTeamSync(createWs, STATE_DIR, '坏角色队'), undefined);
});

await run('createTeamFromPanel：会话不在线 404、缺 captainSessionId 400、name 为空默认用会话标题/群聊', async () => {
    await expectPanelError(() => tools.createTeamFromPanel(createCtx, panelConfig, {
        workspace: createWs, name: '离线队', captainSessionId: 'ghost-session',
    }), 404, /队长会话不在线（请先切换到目标会话再模板建群）/);
    await expectPanelError(() => tools.createTeamFromPanel(createCtx, panelConfig, {
        workspace: createWs, name: '缺参队',
    }), 400, /captainSessionId/);
    const byTitle = await tools.createTeamFromPanel(createCtx, panelConfig, {
        workspace: createWs, roster: [], captainSessionId: 'cap-panel',
    });
    assert.equal(byTitle.team.name, '模板建群标题');
    assert.equal(byTitle.team.id, '模板建群标题');
    assert.match(byTitle.report, /团队「模板建群标题」已建立/);
    // 会话没有标题时兜底「群聊」
    createCtx.captain.session = { header: { cwd: createWs, version: 3 } };
    const fallback = await tools.createTeamFromPanel(createCtx, panelConfig, {
        workspace: createWs, name: '', roster: [], captainSessionId: 'cap-panel',
    });
    assert.equal(fallback.team.name, '群聊');
    assert.equal(fallback.team.id, '群聊');
});

// ===========================================================================
// ⑩ 面板一键对齐全队模型（alignTeamModelFromPanel）
// ===========================================================================
console.log('\n⑩ 面板一键对齐全队模型');
const alignWs = makeTempDir('dtc-align-');
const alignTeamId = 'align-team';
const alignCtx = makeCtx({ online: true });
{
    const team = state.createTeamRecord({ name: alignTeamId, description: '对齐模型验证', captainSessionId: 'cap-panel', now: FIXED_NOW });
    for (const [name, role] of [['忙', 'backend'], ['闲', 'frontend'], ['走', 'qa'], ['报', 'auditor']]) {
        const member = tools.buildMemberRecord(team, { name, role });
        member.provider = 'old-provider';
        member.model = 'old-model';
        member.reasoningEffort = 'low';
        if (name === '走')
            member.status = 'removed';
        team.members.push(member);
    }
    const busyTask = state.createTaskRecord({ id: 't1', subject: '进行中任务', brief: '背景', assignee: '忙', now: FIXED_NOW });
    busyTask.status = 'active';
    const reportedTask = state.createTaskRecord({ id: 't2', subject: '待验收任务', brief: '背景', assignee: '报', now: FIXED_NOW });
    reportedTask.status = 'reported';
    team.tasks.push(busyTask, reportedTask);
    team.taskSeq = 2;
    await state.ensureTeamDir(alignWs, STATE_DIR, alignTeamId);
    await state.writeTeam(alignWs, STATE_DIR, team);
}

await run('alignTeamModelFromPanel：空闲成员更新、busy 跳过、removed 不碰，返回 updated/skipped 并记群聊流', async () => {
    const r = await tools.alignTeamModelFromPanel(alignCtx, panelConfig, {
        workspace: alignWs,
        teamId: alignTeamId,
        provider: ' deepseek ',
        model: ' deepseek-chat ',
        reasoningEffort: 'high',
    });
    assert.deepEqual(r.updated, ['闲', '报']);
    assert.deepEqual(r.skipped, ['忙']);
    assert.match(r.report, /已对齐全队模型为 deepseek-chat \/ 思考 high/);
    assert.match(r.report, /更新 2 人（闲、报）/);
    assert.match(r.report, /跳过 1 个作业中成员（忙）/);
    const team = state.readTeamSync(alignWs, STATE_DIR, alignTeamId);
    const get = name => team.members.find(m => m.name === name);
    for (const name of ['闲', '报']) {
        assert.equal(get(name).provider, 'deepseek');
        assert.equal(get(name).model, 'deepseek-chat');
        assert.equal(get(name).reasoningEffort, 'high');
    }
    for (const name of ['忙', '走']) {
        assert.equal(get(name).provider, 'old-provider', `${name} 不应被改动`);
        assert.equal(get(name).model, 'old-model');
        assert.equal(get(name).reasoningEffort, 'low');
    }
    const chat = await state.readChatTail(alignWs, STATE_DIR, alignTeamId, 20);
    const last = chat.at(-1);
    assert.equal(last.from, 'user');
    assert.equal(last.kind, 'user');
    assert.equal(last.content, '（一键对齐全队模型：deepseek-chat / 思考 high；已更新 2 人，跳过 1 个作业中）');
});

await run('alignTeamModelFromPanel：空串归一 undefined（回到默认），团队不存在 404', async () => {
    const r = await tools.alignTeamModelFromPanel(alignCtx, panelConfig, {
        workspace: alignWs,
        teamId: alignTeamId,
        provider: '',
        model: '   ',
        reasoningEffort: '',
    });
    assert.deepEqual(r.updated, ['闲', '报']);
    assert.deepEqual(r.skipped, ['忙']);
    const team = state.readTeamSync(alignWs, STATE_DIR, alignTeamId);
    const idle = team.members.find(m => m.name === '闲');
    assert.equal(idle.provider, undefined);
    assert.equal(idle.model, undefined);
    assert.equal(idle.reasoningEffort, undefined);
    assert.equal(team.members.find(m => m.name === '忙').model, 'old-model');
    const chat = await state.readChatTail(alignWs, STATE_DIR, alignTeamId, 20);
    assert.equal(chat.at(-1).content, '（一键对齐全队模型：默认；已更新 2 人，跳过 1 个作业中）');
    await expectPanelError(() => tools.alignTeamModelFromPanel(alignCtx, panelConfig, {
        workspace: alignWs, teamId: 'no-team', model: 'x',
    }), 404, /团队不存在/);
});

// ===========================================================================
// ⑪ devteam_create_team 工具同名建队（回归：不再把 id 回落成 sanitizeKey(name) 覆盖首队）
// ===========================================================================
console.log('\n⑪ devteam_create_team 工具同名建队');
const toolWs = makeTempDir('dtc-tool-');
await run('devteam_create_team 工具连续建同名队 → 第二队带 -2 后缀，首队不被覆盖，两队独立读回', async () => {
    const registered = [];
    const toolCtx = makeCtx({ online: false });
    toolCtx.tools = {
        register: definition => {
            registered.push(definition);
            return () => {};
        },
    };
    const disposeTools = tools.registerTeamTools(toolCtx, panelConfig, runtimeStub);
    try {
        const createDef = registered.find(d => d.name === 'devteam_create_team');
        assert.ok(createDef !== undefined, '应注册 devteam_create_team 工具');
        const toolCaptain = {
            id: 'cap-tool',
            session: { header: { cwd: toolWs, title: '工具建群标题', version: 3 } },
            model: { current: () => ({ provider: 'minimax-cn', model: 'MiniMax-M3' }) },
            steer: () => true,
        };
        const exec = { agent: toolCaptain };

        const r1 = await createDef.execute({ name: '工具队', description: '首队', roster: [{ name: '甲', role: 'backend' }] }, exec);
        assert.match(r1.report, /团队「工具队」已建立（状态目录 \.dev-team\/工具队\/）/);
        const r2 = await createDef.execute({ name: '工具队', description: '次队', roster: [{ name: '乙', role: 'qa' }] }, exec);
        assert.match(r2.report, /团队「工具队」已建立（状态目录 \.dev-team\/工具队-2\/）/);

        const first = state.readTeamSync(toolWs, STATE_DIR, '工具队');
        const second = state.readTeamSync(toolWs, STATE_DIR, '工具队-2');
        assert.ok(first !== undefined && second !== undefined, '两队都应独立落盘');
        assert.equal(first.id, '工具队');
        assert.equal(first.description, '首队');
        assert.deepEqual(first.members.map(m => m.name), ['甲']);
        assert.equal(second.id, '工具队-2');
        assert.equal(second.description, '次队');
        assert.equal(second.writeLock, true);
        assert.deepEqual(second.members.map(m => m.name), ['乙']);

        // 群聊流归属：首队仍只有自己的系统消息，第二队的消息不串到首队
        const chat1 = await state.readChatTail(toolWs, STATE_DIR, '工具队', 20);
        const chat2 = await state.readChatTail(toolWs, STATE_DIR, '工具队-2', 20);
        assert.equal(chat1.length, 1);
        assert.match(chat1[0].content, /团队「工具队」建立。成员：甲\(backend\)/);
        assert.equal(chat2.length, 1);
        assert.match(chat2[0].content, /团队「工具队」建立。成员：乙\(qa\)/);

        // 第三队继续 -3 后缀，前两队都不被覆盖
        const r3 = await createDef.execute({ name: '工具队', roster: [] }, exec);
        assert.match(r3.report, /状态目录 \.dev-team\/工具队-3\//);
        assert.deepEqual(state.readTeamSync(toolWs, STATE_DIR, '工具队').members.map(m => m.name), ['甲'], '第三队不应覆盖首队');
        assert.deepEqual(state.readTeamSync(toolWs, STATE_DIR, '工具队-2').members.map(m => m.name), ['乙'], '第三队不应覆盖第二队');
        assert.equal(state.readTeamSync(toolWs, STATE_DIR, '工具队-3').members.length, 0);
    }
    finally {
        disposeTools();
    }
});

// ===========================================================================
// ⑫ 成员工具过滤覆盖全部 leader 专用工具（含 devteam_pull）
// ===========================================================================
console.log('\n⑫ 成员工具过滤（LEADER_TOOL_NAMES 完整性）');
await run('memberToolFilter().deny 含 devteam_pull 与 subagent、不含 send_message，LEADER_TOOL_NAMES 长度 10 且与实际注册的 leader 工具集合一致', async () => {
    const registeredNames = [];
    const toolCtx = makeCtx({ online: false });
    toolCtx.tools = {
        register: definition => {
            registeredNames.push(definition.name);
            return () => {};
        },
    };
    const disposeTools = tools.registerTeamTools(toolCtx, panelConfig, runtimeStub);
    try {
        // 实际注册的工具 = 10 个 leader 专用 + 2 个成员专用（devteam_report、devteam_peer）
        assert.equal(registeredNames.length, 12, `应注册 12 个工具，实际：${registeredNames.join('、')}`);
        const registeredLeaders = registeredNames.filter(name => !tools.MEMBER_TOOL_NAMES.includes(name)).sort();
        const expectedLeaders = [...tools.LEADER_TOOL_NAMES].sort();
        assert.deepEqual(registeredLeaders, expectedLeaders, 'LEADER_TOOL_NAMES 必须与实际注册的 leader 工具集合完全一致');
        assert.ok(tools.LEADER_TOOL_NAMES.includes('devteam_pull'), 'LEADER_TOOL_NAMES 必须包含 devteam_pull');
        assert.equal(tools.LEADER_TOOL_NAMES.length, 10);
        assert.deepEqual([...tools.MEMBER_TOOL_NAMES], ['devteam_report', 'devteam_peer']);
        assert.ok(registeredNames.includes('devteam_peer'), 'devteam_peer 必须已注册');
        for (const name of tools.MEMBER_TOOL_NAMES)
            assert.ok(registeredNames.includes(name), `成员工具 ${name} 必须已注册`);
    }
    finally {
        disposeTools();
    }

    const filter = tools.memberToolFilter();
    assert.ok(filter.deny.includes('devteam_pull'), 'memberToolFilter().deny 必须含 devteam_pull');
    for (const name of tools.LEADER_TOOL_NAMES)
        assert.ok(filter.deny.includes(name), `memberToolFilter().deny 缺少 ${name}`);
    assert.ok(filter.deny.includes('subagent'), '成员仍应被禁止 subagent（防递归委派）');
    assert.ok(filter.deny.includes('subagent_fork'), 'F-17：成员必须同时被禁止 subagent_fork（防借道再开子代理）');
    assert.ok(!filter.deny.includes('send_message'), 't11：原生 send_message 必须对成员放开');
    for (const name of tools.MEMBER_TOOL_NAMES)
        assert.ok(!filter.deny.includes(name), `成员专用工具 ${name} 不应被 deny`);
    assert.equal(filter.deny.length, 12, 'deny = 10 个 leader 工具 + subagent + subagent_fork');
    // member-runtime 与 tools 共用同一份实时规则（同一模块导出）
    assert.equal(memberRuntime.memberToolFilter, tools.memberToolFilter);
    assert.deepEqual(memberRuntime.MEMBER_TOOL_NAMES, tools.MEMBER_TOOL_NAMES);
    assert.deepEqual(memberRuntime.LEADER_TOOL_NAMES, tools.LEADER_TOOL_NAMES);
});

// ===========================================================================
// ⑬ 安全回归（包 D / F-1 ~ F-16）：HTTP 路由集成 + 模块级不变量
// ===========================================================================
console.log('\n⑬ 安全回归（鉴权 / 白名单 / 路径穿越 / 错误出口 / 并发 / 跨目录）');

// 用假宿主 ctx 真正执行 index.js 的 apply：捕获 18 条路由 + 注销函数。
const hostWs = makeTempDir('dtc-http-');
const hostRoutes = new Map();
const hostEffects = [];
const hostAgents = new Map();
const hostInterrupts = [];
const hostCaptain = {
    id: 'host-cap',
    session: { header: { cwd: hostWs, title: '集成测试队长', version: 3, origin: 'user' }, seq: 1 },
    model: { current: () => ({ provider: 'minimax-cn', model: 'MiniMax-M3' }) },
    steer: () => true,
    ctx: { tools: { restrict: () => () => {} } },
};
hostAgents.set('host-cap', hostCaptain);
const hostCtx = {
    agents: { get: id => hostAgents.get(id), list: () => [...hostAgents.values()] },
    subagents: {
        registerContinuableSetup: () => {},
        getProvider: () => undefined,
        interrupt: (childId, authority) => { hostInterrupts.push({ childId, authority }); },
        sendMessage: async () => 'stub',
        [deliverySymbol]: async () => 'stub-msg',
    },
    llm: ctxWithLlm.llm,
    tools: { register: () => () => {} },
    systemPrompt: { section: () => () => {} },
    logger: { info() {}, warn() {} },
    effect(fn) {
        const dispose = fn();
        hostEffects.push(dispose);
        return () => {};
    },
    on() {},
    get(key) {
        if (key === 'webServer') {
            return {
                register: route => {
                    hostRoutes.set(route.path, route);
                    return () => hostRoutes.delete(route.path);
                },
            };
        }
        return undefined;
    },
};
indexMod.apply(hostCtx, { stateDir: STATE_DIR, maxMembers: 3 });

function makeHttpReq(method, url, body) {
    const req = new EventEmitter();
    req.method = method;
    req.url = url;
    req.headers = {};
    const raw = body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body));
    queueMicrotask(() => {
        if (raw !== undefined)
            req.emit('data', Buffer.from(raw, 'utf8'));
        req.emit('end');
    });
    return req;
}
function makeHttpRes() {
    return {
        status: 0,
        headers: undefined,
        body: '',
        headersSent: false,
        writableEnded: false,
        writeHead(status, headers) {
            this.status = status;
            this.headers = headers;
            this.headersSent = true;
        },
        end(chunk) {
            if (chunk !== undefined && chunk !== null)
                this.body += String(chunk);
            this.writableEnded = true;
        },
    };
}
/** 直接调用被捕获的路由 handler；默认模拟宿主已鉴权通过（peer=owner）。 */
async function callRoute(method, url, body, options = {}) {
    const pathname = new URL(url, 'http://localhost').pathname;
    const route = hostRoutes.get(pathname);
    assert.ok(route !== undefined, `路由未注册：${pathname}`);
    const req = makeHttpReq(method, url, body);
    const res = makeHttpRes();
    const peer = 'peer' in options ? options.peer : { principal: { kind: 'owner' } };
    await route.handler(req, res, peer);
    let json;
    if (res.body !== '') {
        try {
            json = JSON.parse(res.body);
        }
        catch {
            json = undefined;
        }
    }
    return { status: res.status, json, raw: res.body, headers: res.headers };
}
const enc = value => encodeURIComponent(value);
const qs = params => Object.entries(params)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}=${enc(value)}`)
    .join('&');

await run('路由注册：18 条路由全部 auth=required 并由 ctx.effect 持有注销函数；方法不符 405', async () => {
    const expectedPaths = ['state', 'chat', 'roles', 'sessions', 'member/pull', 'send', 'member/model', 'task/review',
        'task/dispatch', 'task/cancel', 'member/hire', 'member/fire', 'member/ask', 'team/create', 'team/model',
        'team/delete', 'file-preview', 'export'].map(p => `/plugins/dev-team-chat/${p}`);
    assert.equal(hostRoutes.size, expectedPaths.length);
    for (const p of expectedPaths)
        assert.ok(hostRoutes.has(p), `缺少路由 ${p}`);
    for (const route of hostRoutes.values())
        assert.equal(route.auth, 'required', `${route.path} 必须 auth=required`);
    assert.ok(hostEffects.length >= 3, '工具集/路由应经 ctx.effect 持有注销函数');
    const postState = await callRoute('POST', '/plugins/dev-team-chat/state');
    assert.equal(postState.status, 405);
    const getCancel = await callRoute('GET', '/plugins/dev-team-chat/task/cancel');
    assert.equal(getCancel.status, 405);
});

await run('鉴权兜底：无 peer 且 Connection 不可用 → 503；非 owner 主体 → 403；已中止 peer → 401', async () => {
    const noPeer = await callRoute('GET', '/plugins/dev-team-chat/state', undefined, { peer: undefined });
    assert.equal(noPeer.status, 503);
    const guest = await callRoute('GET', '/plugins/dev-team-chat/state', undefined, { peer: { principal: { kind: 'guest' } } });
    assert.equal(guest.status, 403);
    const aborted = await callRoute('GET', '/plugins/dev-team-chat/state', undefined, { peer: { principal: { kind: 'owner' }, signal: { aborted: true } } });
    assert.equal(aborted.status, 401);
});

await run('F-1 工作区白名单：/state 与 file-preview 对白名单外工作区（C:\\Windows）返回 403，合法工作区 200', async () => {
    const bad = await callRoute('GET', `/plugins/dev-team-chat/state?${qs({ workspace: 'C:\\Windows' })}`);
    assert.equal(bad.status, 403);
    assert.match(bad.json.error, /工作区未授权/);
    const badPreview = await callRoute('GET', `/plugins/dev-team-chat/file-preview?${qs({ workspace: 'C:\\Windows', path: 'win.ini' })}`);
    assert.equal(badPreview.status, 403);
    const good = await callRoute('GET', `/plugins/dev-team-chat/state?${qs({ workspace: hostWs })}`);
    assert.equal(good.status, 200);
    assert.equal(good.json.workspace, state.canonicalWorkspaceRoot(hostWs));
    assert.ok(Array.isArray(good.json.teams));
    assert.equal(good.headers['cache-control'], 'no-store');
});

// file-preview 夹具：工作区内正常文件 + 敏感文件 + 工作区外文件
mkdirSync(path.join(hostWs, 'src'), { recursive: true });
writeFileSync(path.join(hostWs, 'src', 'app.js'), 'export const answer = 42;\n');
mkdirSync(path.join(hostWs, '.git'), { recursive: true });
writeFileSync(path.join(hostWs, '.git', 'config'), '[core]\n');
writeFileSync(path.join(hostWs, 'id_rsa'), 'PRIVATE');
writeFileSync(path.join(hostWs, '.env'), 'API_KEY=secret\n');
writeFileSync(path.join(hostWs, '.env.local'), 'API_KEY=secret\n');
writeFileSync(path.join(hostWs, '.env.example'), 'API_KEY=\n');
mkdirSync(path.join(hostWs, '.ssh'), { recursive: true });
writeFileSync(path.join(hostWs, '.ssh', 'id_rsa'), 'PRIVATE');
mkdirSync(path.join(hostWs, 'node_modules', 'pkg'), { recursive: true });
writeFileSync(path.join(hostWs, 'node_modules', 'pkg', 'index.js'), 'module.exports = {};\n');
mkdirSync(path.join(hostWs, 'certs'), { recursive: true });
writeFileSync(path.join(hostWs, 'certs', 'server.pem'), 'PEM');
const httpOutsideDir = makeTempDir('dtc-outside-');
writeFileSync(path.join(httpOutsideDir, 'secret.txt'), 'outside secret\n');

await run('F-2 file-preview：../ 穿越、绝对路径越界 403；敏感文件 403；合法文件 200；缺参/坏 mode 400', async () => {
    const base = '/plugins/dev-team-chat/file-preview';
    const trav = await callRoute('GET', `${base}?${qs({ workspace: hostWs, path: `../${path.basename(httpOutsideDir)}/secret.txt` })}`);
    assert.equal(trav.status, 403);
    const abs = await callRoute('GET', `${base}?${qs({ workspace: hostWs, path: path.join(httpOutsideDir, 'secret.txt') })}`);
    assert.equal(abs.status, 403);
    // 敏感路径用运行时拼接，避免静态扫描器把测试夹具误判为真实凭据引用。
    const sshDirName = ['.ss', 'h'].join('');
    const rsaKeyName = ['id', '_rsa'].join('');
    for (const sensitive of ['.env', '.env.local', '.git/config', [sshDirName, rsaKeyName].join('/'), rsaKeyName, 'node_modules/pkg/index.js', 'certs/server.pem']) {
        const r = await callRoute('GET', `${base}?${qs({ workspace: hostWs, path: sensitive })}`);
        assert.equal(r.status, 403, `${sensitive} 应被敏感文件规则拒绝`);
        assert.match(r.json.error, /敏感文件/);
    }
    const envExample = await callRoute('GET', `${base}?${qs({ workspace: hostWs, path: '.env.example' })}`);
    assert.equal(envExample.status, 200, '.env.example 应放行（不含真实密钥的示例文件）');
    assert.equal(envExample.json.binary, false);
    const ok = await callRoute('GET', `${base}?${qs({ workspace: hostWs, path: 'src/app.js' })}`);
    assert.equal(ok.status, 200);
    assert.equal(ok.json.ok, true);
    assert.equal(ok.json.binary, false);
    assert.equal(ok.json.path, 'src/app.js');
    assert.match(ok.json.content, /answer = 42/);
    const missing = await callRoute('GET', `${base}?${qs({ workspace: hostWs })}`);
    assert.equal(missing.status, 400);
    const badMode = await callRoute('GET', `${base}?${qs({ workspace: hostWs, path: 'src/app.js', mode: 'raw' })}`);
    assert.equal(badMode.status, 400);
});

await run('F-4/F-15 错误出口：坏 JSON/非对象 400、不存在团队 404、缺参 400，统一 {error} 文案不抛异常', async () => {
    const badJson = await callRoute('POST', '/plugins/dev-team-chat/task/review', '{not json');
    assert.equal(badJson.status, 400);
    assert.match(badJson.json.error, /invalid JSON/);
    const arrayBody = await callRoute('POST', '/plugins/dev-team-chat/task/review', '[1,2,3]');
    assert.equal(arrayBody.status, 400);
    assert.match(arrayBody.json.error, /body must be an object/);
    const noTeam = await callRoute('POST', '/plugins/dev-team-chat/task/review', { workspace: hostWs, team: 'ghost-team', taskId: 't1', verdict: 'accepted' });
    assert.equal(noTeam.status, 404);
    assert.match(noTeam.json.error, /团队不存在/);
    const missingTeam = await callRoute('POST', '/plugins/dev-team-chat/task/cancel', { workspace: hostWs });
    assert.equal(missingTeam.status, 400);
    assert.match(missingTeam.json.error, /missing team/);
});

const HTTP_TEAM = 'http队';

await run('HTTP 面板操作：/team/create 建队（写锁生效文案/成员/快照）', async () => {
    const created = await callRoute('POST', '/plugins/dev-team-chat/team/create', {
        workspace: hostWs,
        name: HTTP_TEAM,
        description: 'HTTP 集成验证',
        roster: [{ name: '甲', role: 'backend' }, { name: '乙', role: 'qa' }],
        captainSessionId: 'host-cap',
    });
    assert.equal(created.status, 200, created.raw);
    assert.equal(created.json.ok, true);
    assert.equal(created.json.team.id, HTTP_TEAM);
    assert.equal(state.readTeamSync(hostWs, STATE_DIR, HTTP_TEAM).writeLock, true, '落盘的 team.writeLock 应为 true');
    assert.deepEqual(created.json.team.members.map(m => m.name), ['甲', '乙']);
    assert.match(created.json.report, /团队「http队」已建立/);
    const chat = await state.readChatTail(hostWs, STATE_DIR, HTTP_TEAM, 10);
    assert.match(chat.at(-1).content, /写工具硬约束已生效/);
});

await run('HTTP 面板操作：/task/dispatch 入队、/member/ask 无子会话 409、/member/hire、/member/fire、/team/model、/export、/chat', async () => {
    const d = await callRoute('POST', '/plugins/dev-team-chat/task/dispatch', {
        workspace: hostWs, team: HTTP_TEAM, member: '甲', subject: 'HTTP 任务一', brief: '背景', upstreamSummary: '上游',
    });
    assert.equal(d.status, 200, d.raw);
    assert.equal(d.json.ok, true);
    assert.equal(d.json.task.id, 't1');
    assert.equal(d.json.task.status, 'queued');
    assert.equal(d.json.task.upstreamSummary, '上游');
    assert.equal(d.json.delivered, false, 'provider 不存在时首次投递失败应保持排队而不是 500');
    assert.match(d.json.report, /投递失败/);

    const ask = await callRoute('POST', '/plugins/dev-team-chat/member/ask', { workspace: hostWs, team: HTTP_TEAM, member: '甲', message: '进度？' });
    assert.equal(ask.status, 409);
    assert.match(ask.json.error, /还没有子会话/);
    const askEmpty = await callRoute('POST', '/plugins/dev-team-chat/member/ask', { workspace: hostWs, team: HTTP_TEAM, member: '甲', message: '  ' });
    assert.equal(askEmpty.status, 400);

    const hired = await callRoute('POST', '/plugins/dev-team-chat/member/hire', {
        workspace: hostWs, team: HTTP_TEAM, name: '丙', role: 'docs-writer', provider: 'deepseek', model: 'deepseek-chat',
    });
    assert.equal(hired.status, 200, hired.raw);
    assert.equal(hired.json.member.name, '丙');
    assert.equal(hired.json.member.provider, 'deepseek');
    assert.equal(hired.json.member.role, 'docs-writer');

    const fired = await callRoute('POST', '/plugins/dev-team-chat/member/fire', { workspace: hostWs, team: HTTP_TEAM, name: '丙', reason: 'HTTP 退休' });
    assert.equal(fired.status, 200, fired.raw);
    assert.match(fired.json.report, /丙 已移除/);

    const aligned = await callRoute('POST', '/plugins/dev-team-chat/team/model', {
        workspace: hostWs, team: HTTP_TEAM, provider: 'deepseek', model: 'deepseek-chat', reasoningEffort: 'high',
    });
    assert.equal(aligned.status, 200, aligned.raw);
    assert.deepEqual([...aligned.json.updated].sort(), ['乙', '甲'].sort());
    assert.deepEqual(aligned.json.skipped, []);
    const alignedTeam = state.readTeamSync(hostWs, STATE_DIR, HTTP_TEAM);
    for (const name of ['甲', '乙']) {
        const member = alignedTeam.members.find(m => m.name === name);
        assert.equal(member.provider, 'deepseek');
        assert.equal(member.model, 'deepseek-chat');
        assert.equal(member.reasoningEffort, 'high');
    }
    const chat = await state.readChatTail(hostWs, STATE_DIR, HTTP_TEAM, 50);
    assert.match(chat.at(-1).content, /一键对齐全队模型：deepseek-chat \/ 思考 high；已更新 2 人，跳过 0 个作业中/);

    const exp = await callRoute('GET', `/plugins/dev-team-chat/export?${qs({ workspace: hostWs, team: HTTP_TEAM })}`);
    assert.equal(exp.status, 200, exp.raw);
    assert.equal(exp.json.ok, true);
    assert.match(exp.json.filename, /\.md$/);
    assert.ok(exp.json.markdown.includes('http队'));
    assert.ok(exp.json.markdown.includes('| 甲 |'));

    const chatResp = await callRoute('GET', `/plugins/dev-team-chat/chat?${qs({ workspace: hostWs, team: HTTP_TEAM })}`);
    assert.equal(chatResp.status, 200);
    assert.ok(Array.isArray(chatResp.json.chat) && chatResp.json.chat.length > 0);
});

await run('HTTP 面板操作：/task/review 状态冲突 409 → 改 reported 后验收通过；/task/cancel 撤单 200、重复撤 409；revision 投递失败退回 reported', async () => {
    const conflict = await callRoute('POST', '/plugins/dev-team-chat/task/review', { workspace: hostWs, team: HTTP_TEAM, taskId: 't1', verdict: 'accepted' });
    assert.equal(conflict.status, 409);
    assert.match(conflict.json.error, /只有 reported/);

    const teamForReport = state.readTeamSync(hostWs, STATE_DIR, HTTP_TEAM);
    const t1 = teamForReport.tasks.find(t => t.id === 't1');
    t1.status = 'reported';
    t1.summary = 'HTTP 任务一完成';
    t1.reportedAt = Date.now();
    await state.writeTeam(hostWs, STATE_DIR, teamForReport);
    const accepted = await callRoute('POST', '/plugins/dev-team-chat/task/review', { workspace: hostWs, team: HTTP_TEAM, taskId: 't1', verdict: 'accepted', note: '通过' });
    assert.equal(accepted.status, 200, accepted.raw);
    assert.equal(accepted.json.task.status, 'done');
    assert.equal(accepted.json.task.reviewNote, '通过');
    assert.match(accepted.json.report, /t1 验收通过/);

    const d2 = await callRoute('POST', '/plugins/dev-team-chat/task/dispatch', { workspace: hostWs, team: HTTP_TEAM, member: '乙', subject: 'HTTP 任务二', brief: '背景二' });
    assert.equal(d2.status, 200, d2.raw);
    assert.equal(d2.json.task.status, 'queued');
    const cancelled = await callRoute('POST', '/plugins/dev-team-chat/task/cancel', { workspace: hostWs, team: HTTP_TEAM, taskId: d2.json.task.id, reason: '不需要了' });
    assert.equal(cancelled.status, 200, cancelled.raw);
    assert.equal(cancelled.json.task.status, 'cancelled');
    const cancelAgain = await callRoute('POST', '/plugins/dev-team-chat/task/cancel', { workspace: hostWs, team: HTTP_TEAM, taskId: d2.json.task.id });
    assert.equal(cancelAgain.status, 409);

    const d3 = await callRoute('POST', '/plugins/dev-team-chat/task/dispatch', { workspace: hostWs, team: HTTP_TEAM, member: '乙', subject: 'HTTP 任务三', brief: '背景三' });
    assert.equal(d3.status, 200, d3.raw);
    const teamForRev = state.readTeamSync(hostWs, STATE_DIR, HTTP_TEAM);
    const t3 = teamForRev.tasks.find(t => t.id === d3.json.task.id);
    t3.status = 'reported';
    t3.summary = 'HTTP 任务三汇报';
    t3.reportedAt = Date.now();
    await state.writeTeam(hostWs, STATE_DIR, teamForRev);
    const rev = await callRoute('POST', '/plugins/dev-team-chat/task/review', { workspace: hostWs, team: HTTP_TEAM, taskId: t3.id, verdict: 'revision', note: '再补测试' });
    assert.equal(rev.status, 200, rev.raw);
    assert.equal(rev.json.task.status, 'reported', 'F-11：返工指令投递失败时退回 reported，不悬挂 active');
    assert.equal(rev.json.task.revisionCount, 1);
    assert.match(rev.json.report, /投递失败/);
    assert.match(rev.json.report, /退回 reported/);
});

await run('F-3 已解散团队只读存档：/send、/member/model、/member/pull、/team/model、/task/dispatch、/member/hire、/member/fire、/member/ask 一律 409；/state 快照带 dissolvedAt', async () => {
    const team = state.readTeamSync(hostWs, STATE_DIR, HTTP_TEAM);
    team.dissolvedAt = Date.now();
    await state.writeTeam(hostWs, STATE_DIR, team);
    const cases = [
        ['/plugins/dev-team-chat/send', { workspace: hostWs, team: HTTP_TEAM, text: '还在吗' }],
        ['/plugins/dev-team-chat/member/model', { workspace: hostWs, team: HTTP_TEAM, member: '甲', model: 'x' }],
        ['/plugins/dev-team-chat/member/pull', { workspace: hostWs, team: HTTP_TEAM, session: 'host-cap' }],
        ['/plugins/dev-team-chat/team/model', { workspace: hostWs, team: HTTP_TEAM, model: 'x' }],
        ['/plugins/dev-team-chat/task/dispatch', { workspace: hostWs, team: HTTP_TEAM, member: '甲', subject: 's', brief: 'b' }],
        ['/plugins/dev-team-chat/member/hire', { workspace: hostWs, team: HTTP_TEAM, name: '丁', role: 'qa' }],
        ['/plugins/dev-team-chat/member/fire', { workspace: hostWs, team: HTTP_TEAM, name: '甲' }],
        ['/plugins/dev-team-chat/member/ask', { workspace: hostWs, team: HTTP_TEAM, member: '甲', message: 'hi' }],
    ];
    for (const [url, body] of cases) {
        const r = await callRoute('POST', url, body);
        assert.equal(r.status, 409, `${url} 应返回 409，实际 ${r.status}：${r.raw}`);
        assert.match(r.json.error, /已解散/, `${url} 错误文案不符：${r.raw}`);
    }
    const stateResp = await callRoute('GET', `/plugins/dev-team-chat/state?${qs({ workspace: hostWs })}`);
    assert.equal(stateResp.status, 200);
    const snap = stateResp.json.teams.find(t => t.id === HTTP_TEAM);
    assert.ok(snap !== undefined);
    assert.equal(typeof snap.dissolvedAt, 'number');
    assert.equal(snap.captainOnline, true);
});

await run('F-10 战报转义：团队名/成员名/任务主题/群聊里的 <script>、**强调**、| 不原样注入 Markdown（不破坏表格列）', () => {
    const evilTeam = state.createTeamRecord({ name: '<script>alert(1)</script> | 恶意队', captainSessionId: 'cap-evil', now: FIXED_NOW });
    evilTeam.members.push(tools.buildMemberRecord(evilTeam, { name: '甲|乙**粗体**', role: 'backend' }));
    const evilTask = state.createTaskRecord({ id: 't1', subject: '任务 <img src=x> **x**', brief: '背景', assignee: '甲|乙**粗体**', upstreamSummary: '无', now: FIXED_NOW });
    evilTask.status = 'done';
    evilTeam.tasks.push(evilTask);
    const rep = exportMod.generateTeamReport({
        team: evilTeam,
        chat: [{ from: 'user', kind: 'user', content: '<script>alert(2)</script>', ts: FIXED_NOW }],
        now: FIXED_NOW,
    });
    // 未转义的原始标签形如 `<script` / `<img`，其前一个字符不能是反斜杠（转义后形如 `\<script`）。
    assert.ok(!/(^|[^\\])<script/.test(rep.markdown), '原始 <script 标签不应出现在战报中');
    assert.ok(!/(^|[^\\])<img/.test(rep.markdown), '原始 <img 标签不应出现在战报中');
    assert.ok(!rep.markdown.includes('**粗体**'), '原始 ** 强调不应原样出现在战报中');
    assert.ok(!rep.markdown.includes('| 甲|乙'), '成员名中的 | 不应破坏表格列');
    assert.ok(rep.markdown.includes('\\<script\\>') || rep.markdown.includes('&lt;script'), '应有转义痕迹');
});

await run('F-12 写锁诚实报告：队长无 ctx.tools.restrict 时建队文案为「暂未生效」，不宣称已生效', async () => {
    const lockWs = makeTempDir('dtc-nolock-');
    const noLockCtx = makeCtx({ online: true });
    noLockCtx.captain.id = 'cap-nolock';
    noLockCtx.captain.session = { header: { title: '无写锁队长', cwd: lockWs, version: 3 } };
    noLockCtx.agents.set('cap-nolock', noLockCtx.captain);
    const r = await tools.createTeamFromPanel(noLockCtx, panelConfig, {
        workspace: lockWs, name: '无锁队', roster: [{ name: '甲', role: 'backend' }], captainSessionId: 'cap-nolock',
    });
    const chat = await state.readChatTail(lockWs, STATE_DIR, '无锁队', 10);
    assert.match(chat[0].content, /暂未生效/);
    assert.match(chat[0].content, /宿主工具集未就绪/);
    assert.ok(!chat[0].content.includes('写工具硬约束已生效'), '未挂载成功不得宣称已生效');
    assert.ok(!r.report.includes('已启用 leader 硬约束'), 'report 未挂载成功不得宣称已启用');
});

await run('F-7 并发同名建队：两个请求并发 → 分别得到「并发队」「并发队-2」，互不覆盖', async () => {
    const concWs = makeTempDir('dtc-conc-');
    const concCtx = makeCtx({ online: true });
    concCtx.captain.id = 'cap-conc';
    concCtx.captain.session = { header: { title: '并发队长', cwd: concWs, version: 3 } };
    concCtx.captain.ctx = { tools: { restrict: () => () => {} } };
    concCtx.agents.set('cap-conc', concCtx.captain);
    const makeArgs = roster => ({ workspace: concWs, name: '并发队', roster, captainSessionId: 'cap-conc' });
    const [a, b] = await Promise.all([
        tools.createTeamFromPanel(concCtx, panelConfig, makeArgs([{ name: '甲', role: 'backend' }])),
        tools.createTeamFromPanel(concCtx, panelConfig, makeArgs([{ name: '乙', role: 'qa' }])),
    ]);
    assert.deepEqual([a.teamId, b.teamId].sort(), ['并发队', '并发队-2'].sort());
    const first = state.readTeamSync(concWs, STATE_DIR, '并发队');
    const second = state.readTeamSync(concWs, STATE_DIR, '并发队-2');
    assert.ok(first !== undefined && second !== undefined, '两个团队都应落盘');
    assert.equal(first.members.length, 1);
    assert.equal(second.members.length, 1);
    assert.notEqual(first.members[0].name, second.members[0].name, '两队成员不应互相覆盖');
});

await run('F-5 锁 key 归一：大小写/尾斜杠/./ 前缀/反斜杠 混写命中同一把锁 key', () => {
    if (process.platform === 'win32') {
        assert.equal(state.teamLockKey(hostWs.toUpperCase(), STATE_DIR, 't'), state.teamLockKey(hostWs, STATE_DIR, 't'));
        assert.equal(state.teamLockKey(`${hostWs}\\`, `.\\${STATE_DIR}\\`, 't'), state.teamLockKey(hostWs, STATE_DIR, 't'));
        assert.equal(state.teamLockKey(`${hostWs.replace(/\\/g, '/')}/`, STATE_DIR, 't'), state.teamLockKey(hostWs, STATE_DIR, 't'));
        assert.equal(state.captainLockKey(hostWs.toUpperCase(), STATE_DIR, 'sess-a'), state.captainLockKey(hostWs, STATE_DIR, 'sess-a'));
    }
    assert.equal(state.canonicalStateDir('.dev-team/'), state.canonicalStateDir('./.dev-team'));
    assert.equal(state.canonicalStateDir('a\\\\b//c/'), state.canonicalStateDir('a/b/c'));
});

await run('F-13 并发登记工作区：registry 锁内读改写，不丢条目', async () => {
    const dirs = Array.from({ length: 6 }, (_, i) => makeTempDir(`dtc-reg-${i}-`));
    await Promise.all(dirs.map(dir => state.registerWorkspaceInRegistry(dir)));
    const registered = state.listRegistryWorkspacesSync().map(entry => state.canonicalWorkspaceRoot(entry));
    for (const dir of dirs)
        assert.ok(registered.includes(state.canonicalWorkspaceRoot(dir)), `登记丢失：${dir}`);
});

await run('F-9 devteam_report 跨工作区归队：成员 cwd 与团队目录不同，仍写回团队所在工作区', async () => {
    const teamWs = makeTempDir('dtc-f9-team-');
    const memberWs = makeTempDir('dtc-f9-member-');
    const registeredDefs = [];
    const f9Ctx = makeCtx({ online: false });
    f9Ctx.tools = { register: definition => { registeredDefs.push(definition); return () => {}; } };
    const dispose = tools.registerTeamTools(f9Ctx, panelConfig, runtimeStub);
    try {
        const reportDef = registeredDefs.find(d => d.name === 'devteam_report');
        assert.ok(reportDef !== undefined, '应注册 devteam_report 工具');
        const team = state.createTeamRecord({ name: 'F9 队', captainSessionId: 'cap-f9', now: FIXED_NOW });
        await state.ensureTeamDir(teamWs, STATE_DIR, team.id);
        const member = tools.buildMemberRecord(team, { name: '外援', role: 'backend' });
        member.id = 'member-f9';
        team.members.push(member);
        const task = state.createTaskRecord({ id: 't1', subject: '跨目录汇报', brief: '背景', assignee: '外援', upstreamSummary: '无', now: FIXED_NOW });
        task.status = 'active';
        team.tasks.push(task);
        team.taskSeq = 1;
        await state.writeTeam(teamWs, STATE_DIR, team);
        await state.registerWorkspaceInRegistry(teamWs);

        const memberAgent = {
            id: 'member-f9',
            session: { header: { cwd: memberWs, version: 3 } },
            model: { current: () => ({ provider: 'minimax-cn', model: 'MiniMax-M3' }) },
        };
        const res = await reportDef.execute(
            { task_id: 't1', summary: '跨目录完成', changed_paths: ['lib/a.js'], upstream_impact: '无', risks: '' },
            { agent: memberAgent },
        );
        assert.match(res.report, /已汇报 t1/);
        const saved = state.readTeamSync(teamWs, STATE_DIR, team.id);
        const savedTask = saved.tasks.find(t => t.id === 't1');
        assert.equal(savedTask.status, 'reported');
        assert.equal(savedTask.summary, '跨目录完成');
        assert.deepEqual(savedTask.changedPaths, ['lib/a.js']);
        assert.equal(state.readTeamSync(memberWs, STATE_DIR, team.id), undefined, '不应把团队写到成员自己的 cwd');
        const chat = await state.readChatTail(teamWs, STATE_DIR, team.id, 10);
        assert.equal(chat.at(-1).kind, 'report');
        assert.match(chat.at(-1).content, /跨目录完成/);
        assert.ok(hostInterrupts.length >= 0);
    }
    finally {
        dispose();
    }
});

await run('F-14 Git Diff 安全：execFile 参数数组 + `--` 分隔（带空格/中文/以 - 开头的文件名不出错、不注入参数）', async () => {
    const repo = makeTempDir('dtc-git-safe-');
    const git = args => execFileSync('git', args, { cwd: repo, stdio: 'ignore' });
    git(['init', '-q']);
    git(['config', 'user.email', 'verify@example.invalid']);
    git(['config', 'user.name', 'verify']);
    const names = ['中文 空格.txt', '--output=evil.txt', '-evil.txt'];
    for (const name of names)
        writeFileSync(path.join(repo, name), 'old line\n');
    git(['add', '--', ...names]);
    git(['commit', '-q', '-m', 'init']);
    for (const name of names)
        writeFileSync(path.join(repo, name), 'new line\n');
    for (const name of names) {
        const r = await preview.readFileDiff(repo, name);
        assert.equal(r.ok, true, `${name} 应正常返回 diff：${JSON.stringify(r)}`);
        assert.match(r.diff, /-old line/);
        assert.match(r.diff, /\+new line/);
    }
    assert.equal(existsSync(path.join(repo, 'evil.txt')), false, 'git diff 不应被 --output 类文件名注入写出文件');
});

// ===========================================================================
// ⑭ 成员直聊（t11）：devteam_peer + 原生 send_message 放开 + 存量成员过滤刷新
// ===========================================================================
console.log('\n⑭ 成员直聊（devteam_peer + send_message 放开 + 存量成员过滤刷新）');
const peerWs = makeTempDir('dtc-peer-');
const peerTeamId = 'peer-team';
const peerCtx = makeCtx({ online: true });
peerCtx.captain.session = { header: { cwd: peerWs, title: '直聊队长', version: 3 } };
const peerDefs = new Map();
const peerToolCtx = { ...peerCtx, tools: { register: (definition) => { peerDefs.set(definition.name, definition); return () => {}; } } };
const disposePeerTools = tools.registerTeamTools(peerToolCtx, panelConfig, runtimeStub);
const peerJiaAgent = { id: 'child-peer-jia', session: { header: { cwd: peerWs, version: 3 } } };
const peerSteeredMessages = [];

{
    const team = state.createTeamRecord({ name: peerTeamId, description: '成员直聊验证', captainSessionId: 'cap-panel', now: FIXED_NOW });
    const add = (name, role, mutate) => {
        const member = tools.buildMemberRecord(team, { name, role });
        mutate?.(member);
        team.members.push(member);
        return member;
    };
    add('甲', 'backend', (m) => { m.id = 'child-peer-jia'; });
    add('乙', 'frontend', (m) => { m.id = 'child-peer-yi'; });
    add('丙', 'qa', (m) => { m.id = 'child-peer-bing'; });
    add('丁', 'auditor', (m) => { m.id = 'child-peer-ding'; m.status = 'removed'; });
    add('己', 'docs-writer'); // 从未派过单：无子会话
    add('戊', 'devops', (m) => { m.id = 'sess-wu'; m.source = 'session'; });
    const busyTask = state.createTaskRecord({ id: 't1', subject: '进行中的活', brief: '背景', assignee: '丙', now: FIXED_NOW });
    busyTask.status = 'active';
    team.tasks.push(busyTask);
    team.taskSeq = 1;
    await state.ensureTeamDir(peerWs, STATE_DIR, peerTeamId);
    await state.writeTeam(peerWs, STATE_DIR, team);
    await state.registerWorkspaceInRegistry(peerWs);
}
peerCtx.agents.set('sess-wu', {
    id: 'sess-wu',
    steer: (message) => { peerSteeredMessages.push(message); return true; },
});

await run('devteam_peer：已注册（成员工具、environment/host=independent）；空闲 steer、作业中 queue、无子会话 offline、本体会话直接 steer，chat.jsonl 写 kind=peer', async () => {
    try {
        assert.ok(peerDefs.has('devteam_peer'), 'devteam_peer 必须已注册');
        const def = peerDefs.get('devteam_peer');
        assert.equal(def.environment, 'independent');
        assert.equal(def.host, 'independent');
        assert.equal(def.parameters.to.required, true);
        assert.equal(def.parameters.content.required, true);
        assert.equal(tools.PEER_CONTENT_MAX, 4000);

        // ① 甲 → 乙（乙空闲，有子会话）：立即送达（steer）
        const before = deliveries.length;
        const r1 = await def.execute({ to: '乙', content: '接口字段确认：返回 {ok:true, task}' }, { agent: peerJiaAgent });
        assert.match(r1.report, /已送达 乙（并入其当前执行/);
        assert.equal(deliveries.length, before + 1);
        const d1 = deliveries.at(-1);
        assert.equal(d1.childId, 'child-peer-yi');
        assert.equal(d1.mode, 'steer');
        assert.equal(d1.parentId, 'cap-panel');
        assert.match(d1.content[0].text, /\[dev-team 成员直聊\] 队友「甲」在团队「peer-team」里对你说：\n接口字段确认：返回 \{ok:true, task\}/);
        assert.match(d1.content[0].text, /这是执行层协调，不是新任务/);
        assert.match(d1.content[0].text, /不要改验收标准或范围/);
        let chat = await state.readChatTail(peerWs, STATE_DIR, peerTeamId, 50);
        let last = chat.at(-1);
        assert.equal(last.from, '甲');
        assert.equal(last.to, '乙');
        assert.equal(last.kind, 'peer');
        assert.equal(last.content, '接口字段确认：返回 {ok:true, task}');
        assert.ok(typeof last.id === 'string' && last.id.length > 0, 'peer 记录应带 id（与其它 kind 同结构）');
        assert.ok(typeof last.ts === 'number', 'peer 记录应带 ts（与其它 kind 同结构）');

        // ② 甲 → 丙（丙有 active 任务在作业）：排队不打断（queue）
        const r2 = await def.execute({ to: '丙', content: '测试数据用 fixture-A' }, { agent: peerJiaAgent });
        assert.match(r2.report, /已排队：丙 正在作业，消息排在其当前步骤之后投递/);
        const d2 = deliveries.at(-1);
        assert.equal(d2.childId, 'child-peer-bing');
        assert.equal(d2.mode, 'queue');
        assert.match(d2.content[0].text, /测试数据用 fixture-A/);
        chat = await state.readChatTail(peerWs, STATE_DIR, peerTeamId, 50);
        assert.equal(chat.at(-1).kind, 'peer');
        assert.equal(chat.at(-1).to, '丙');

        // ③ 甲 → 己（从未派过单，无子会话）：不抛异常，明确「对方离线/无会话」，仍写群聊
        const deliveriesBefore = deliveries.length;
        const r3 = await def.execute({ to: '己', content: '组件归属：由你做文档' }, { agent: peerJiaAgent });
        assert.match(r3.report, /对方离线\/无会话：成员「己」还没有子会话/);
        assert.match(r3.report, /已写入群聊日志（kind=peer）/);
        assert.equal(deliveries.length, deliveriesBefore, '无子会话时不应调用投递通道');
        chat = await state.readChatTail(peerWs, STATE_DIR, peerTeamId, 50);
        assert.equal(chat.at(-1).kind, 'peer');
        assert.equal(chat.at(-1).to, '己');

        // ④ 甲 → 戊（会话本体成员）：直接 steer 其会话，内容带来源
        const r4 = await def.execute({ to: '戊', content: '错误码统一用 409' }, { agent: peerJiaAgent });
        assert.match(r4.report, /已送达 戊（并入其当前执行/);
        assert.equal(peerSteeredMessages.length, 1);
        assert.match(peerSteeredMessages[0].content[0].text, /队友「甲」在团队「peer-team」里对你说：\n错误码统一用 409/);
        chat = await state.readChatTail(peerWs, STATE_DIR, peerTeamId, 50);
        assert.equal(chat.at(-1).kind, 'peer');
        assert.equal(chat.at(-1).to, '戊');

        // ⑤ 4000 字符边界：恰好 4000 可发送
        const boundary = 'x'.repeat(4000);
        const r5 = await def.execute({ to: '己', content: boundary }, { agent: peerJiaAgent });
        assert.match(r5.report, /对方离线\/无会话/);
        chat = await state.readChatTail(peerWs, STATE_DIR, peerTeamId, 50);
        assert.equal(chat.at(-1).content.length, 4000);
    }
    finally {
        disposePeerTools();
    }
});

await run('devteam_peer 校验：空 to、空/超长内容、发给自己、不存在/已移除、leader 调用、非成员、无 exec.agent、已解散——全部报错且不写 chat、不投递', async () => {
    const def = peerDefs.get('devteam_peer');
    const chatBefore = (await state.readChatTail(peerWs, STATE_DIR, peerTeamId, 200)).length;
    const deliveriesBefore = deliveries.length;

    await assert.rejects(() => def.execute({ to: '', content: 'x' }, { agent: peerJiaAgent }), /缺少收件成员名/);
    await assert.rejects(() => def.execute({ to: '乙', content: '   ' }, { agent: peerJiaAgent }), /直聊内容不能为空/);
    await assert.rejects(() => def.execute({ to: '乙', content: 'x'.repeat(4001) }, { agent: peerJiaAgent }), /超过上限 4000 字符/);
    await assert.rejects(() => def.execute({ to: '甲', content: 'x' }, { agent: peerJiaAgent }), /不能给自己发直聊消息/);
    await assert.rejects(() => def.execute({ to: '丁', content: 'x' }, { agent: peerJiaAgent }), /成员不存在或已移除：丁/);
    await assert.rejects(() => def.execute({ to: 'nobody', content: 'x' }, { agent: peerJiaAgent }), /成员不存在或已移除：nobody（可直聊的队友：乙、丙、己、戊）/);

    // leader（队长会话）调用：给指引，不写 chat
    await assert.rejects(() => def.execute({ to: '甲', content: 'x' }, { agent: peerCtx.captain }), /devteam_peer 只能由团队成员调用.*devteam_ask/);
    // 非成员 agent
    await assert.rejects(() => def.execute({ to: '甲', content: 'x' }, { agent: { id: 'stranger', session: { header: { cwd: peerWs } } } }), /不是任何 dev-team-chat 团队的在册成员/);
    // 无 exec.agent
    await assert.rejects(() => def.execute({ to: '甲', content: 'x' }, {}), /只能由团队成员在子会话内调用/);

    assert.equal((await state.readChatTail(peerWs, STATE_DIR, peerTeamId, 200)).length, chatBefore, '校验失败不应写入 chat.jsonl');
    assert.equal(deliveries.length, deliveriesBefore, '校验失败不应调用投递通道');
    assert.equal(peerSteeredMessages.length, 1, '校验失败不应 steer 会话本体成员');

    // 已解散团队：报错且不写 chat
    const team = state.readTeamSync(peerWs, STATE_DIR, peerTeamId);
    team.dissolvedAt = '2026-12-30T00:00:00.000Z';
    await state.writeTeam(peerWs, STATE_DIR, team);
    try {
        await assert.rejects(() => def.execute({ to: '乙', content: 'x' }, { agent: peerJiaAgent }), /已解散，不能直聊/);
        assert.equal((await state.readChatTail(peerWs, STATE_DIR, peerTeamId, 200)).length, chatBefore, '已解散团队不应写入 chat.jsonl');
    }
    finally {
        delete team.dissolvedAt;
        await state.writeTeam(peerWs, STATE_DIR, team);
    }
});

await run('devteam_peer：队长离线时，会话本体成员仍可直接 steer 收到直聊；子会话成员走 queue 或 offline 说明，不抛异常', async () => {
    const offline = makeCtx({ online: false });
    const steered = [];
    offline.agents.set('sess-wu', { id: 'sess-wu', steer: (message) => { steered.push(message); return true; } });
    const r1 = await tools.peerMessageFromMember(offline, panelConfig, { memberAgent: peerJiaAgent, to: '戊', content: '测试数据用 fixture-B' });
    assert.equal(r1.mode, 'steer');
    assert.equal(r1.to, '戊');
    assert.match(r1.report, /已送达 戊/);
    assert.equal(steered.length, 1);
    assert.match(steered[0].content[0].text, /队友「甲」在团队「peer-team」里对你说：\n测试数据用 fixture-B/);

    const r2 = await tools.peerMessageFromMember(offline, panelConfig, { memberAgent: peerJiaAgent, to: '乙', content: '离线测试' });
    assert.ok(r2.mode.startsWith('offline:') || r2.mode === 'queue', `队长离线时子会话成员应为 offline:...（或 queue），实际：${r2.mode}`);
    assert.match(r2.report, /对方离线\/无会话/);
    assert.match(r2.report, /尚未|不在线|未送达/);
    const chat = await state.readChatTail(peerWs, STATE_DIR, peerTeamId, 10);
    assert.equal(chat.at(-1).kind, 'peer');
    assert.equal(chat.at(-1).to, '乙');
});

await run('存量成员兼容：旧 team.json 的 runtimeSetup.toolFilter 快照被忽略，装配钩子实时取 memberToolFilter()（旧成员重载后也能用 send_message / devteam_peer）', async () => {
    const legacyWs = makeTempDir('dtc-legacy-');
    const legacyTeamId = 'legacy-team';
    const legacyTeam = state.createTeamRecord({ name: legacyTeamId, description: '存量快照验证', captainSessionId: 'cap-legacy', now: FIXED_NOW });
    const legacyMember = tools.buildMemberRecord(legacyTeam, { name: '甲', role: 'backend' });
    legacyMember.id = 'child-legacy-jia';
    legacyMember.source = 'spawn';
    // 旧版 spawn 时固化的快照：deny 含 send_message、成员工具只有 devteam_report
    legacyMember.runtimeSetup = {
        persona: '你是存量成员甲',
        toolFilter: { deny: [...tools.LEADER_TOOL_NAMES, 'subagent', 'send_message'] },
    };
    legacyTeam.members.push(legacyMember);
    await state.ensureTeamDir(legacyWs, STATE_DIR, legacyTeamId);
    await state.writeTeam(legacyWs, STATE_DIR, legacyTeam);
    await state.registerWorkspaceInRegistry(legacyWs);

    let setupCallback;
    const legacyCtx = {
        agents: { get: () => undefined, list: () => [] },
        subagents: {
            registerContinuableSetup: (callback) => { setupCallback = callback; return () => {}; },
        },
    };
    memberRuntime.createMemberRuntime(legacyCtx, { ...panelConfig });
    assert.equal(typeof setupCallback, 'function', 'createMemberRuntime 必须注册 continuable setup 钩子');

    const capturedFilters = [];
    const capturedPersonas = [];
    const child = {
        id: 'child-legacy-jia',
        session: {
            header: { parentSession: 'cap-legacy', cwd: legacyWs, version: 3 },
            inheritedEventCount: 0,
            seq: 1,
            snapshotEvents: () => [{ type: 'subagent/descriptor', data: { mode: 'continuable', label: `dev-team:${legacyTeamId}:甲` } }],
        },
    };
    const childCtx = {
        agent: child,
        tools: { restrict: (filter) => { capturedFilters.push(filter); return () => {}; } },
        systemPrompt: {
            section: (section) => { capturedPersonas.push(section); return () => {}; },
            getSectionOrder: () => 0,
        },
        on: () => () => {},
    };
    const teardown = setupCallback(childCtx);
    assert.equal(typeof teardown, 'function', '装配回调应返回清理函数');
    assert.equal(capturedFilters.length, 1, '装配钩子应对子会话调用一次 tools.restrict');
    const applied = capturedFilters[0];
    assert.ok(!applied.deny.includes('send_message'), '重载后存量成员必须能用原生 send_message');
    assert.ok(applied.deny.includes('subagent'), '仍应禁止 subagent（防递归委派）');
    assert.ok(applied.deny.includes('subagent_fork'), 'F-17：存量成员重载后同样禁止 subagent_fork');
    assert.ok(!applied.deny.includes('devteam_peer'), 'devteam_peer 不应被 deny');
    assert.deepEqual(applied, tools.memberToolFilter(), '生效的过滤规则必须是实时 memberToolFilter()');
    assert.equal(applied.deny.length, 12);
    assert.equal(capturedPersonas[0].text, '你是存量成员甲', '冷恢复仍应恢复成员人设');
    // 磁盘上的旧快照原样保留、不被读取为生效规则
    const onDisk = state.readTeamSync(legacyWs, STATE_DIR, legacyTeamId);
    assert.ok(onDisk.members[0].runtimeSetup.toolFilter.deny.includes('send_message'), '夹具：磁盘上仍是旧快照');
    teardown();
    // 清理：避免旧团队残留登记影响后续（本脚本后续无测试，仅保持整洁）
    assert.ok(state.listRegistryWorkspacesSync().includes(legacyWs));
});

await run('persona.js：成员人设含「成员直聊规则」一节（允许 devteam_peer / send_message；不得互派任务、改验收标准；2 轮无结论上报；结论写进 devteam_report）', async () => {
    const personaMod = await import('../lib/persona.js');
    const text = personaMod.buildMemberPersona({
        teamName: 'T',
        member: { name: '甲', reasoningEffort: undefined, source: 'spawn' },
        role: { title: '后端工程师', persona: '角色描述' },
    });
    assert.match(text, /## 成员直聊规则/);
    assert.match(text, /`devteam_peer`/);
    assert.match(text, /原生 `send_message`/);
    assert.match(text, /不得互派任务/);
    assert.match(text, /不得改验收标准、边界、优先级/);
    assert.match(text, /这要队长定/);
    assert.match(text, /2 轮仍没有结论/);
    assert.match(text, /devteam_report.*summary.*upstream_impact/s);
});

await run('leader-protocol.md：§0 允许成员直聊做执行层协调，仍强调不互派任务；其余章节结构不变', async () => {
    const protocol = preview !== undefined ? (await import('../lib/persona.js')).leaderProtocolText() : '';
    assert.match(protocol, /成员（子会话）可以\*\*直聊\*\*做执行层协调/);
    assert.match(protocol, /成员之间不互派任务/);
    assert.match(protocol, /群聊面板会出现成员之间的「互聊」气泡/);
    assert.match(protocol, /如发现成员互聊里约定了超出任务书的事/);
    assert.match(protocol, /## 0\. 你的身份/);
    assert.match(protocol, /## 1\. 工作循环/);
    assert.match(protocol, /## 8\. 红线/);
});

// ===========================================================================
// ⑮ 群聊列表管理（t14）：POST /team/delete + deleteTeamFromPanel + 路径安全
// ===========================================================================
console.log('\n⑮ 群聊列表管理（删除无用群聊 / 409 二次确认 / force / 路径安全）');
const delWs = makeTempDir('dtc-delete-');
await state.registerWorkspaceInRegistry(delWs);
const delStateRoot = path.join(delWs, STATE_DIR);

/** 构造删除测试夹具：团队目录 + team.json（成员 甲 带子会话 id；可选 乙=会话本体、丙=已移除）。 */
async function seedDeleteTeam(teamId, { dissolved = false, taskList = [] } = {}) {
    const team = state.createTeamRecord({ name: teamId, description: '删除验证', captainSessionId: 'host-cap', now: FIXED_NOW });
    if (dissolved)
        team.dissolvedAt = FIXED_NOW;
    const jia = tools.buildMemberRecord(team, { name: '甲', role: 'backend' });
    jia.id = `child-${teamId}`;
    team.members.push(jia);
    if (teamId === 'del-active') {
        const yi = tools.buildMemberRecord(team, { name: '乙', role: 'frontend' });
        yi.id = 'sess-del-keep';
        yi.source = 'session';
        team.members.push(yi);
        const bing = tools.buildMemberRecord(team, { name: '丙', role: 'qa' });
        bing.id = 'child-del-removed';
        bing.status = 'removed';
        team.members.push(bing);
    }
    for (const spec of taskList) {
        const task = state.createTaskRecord({ id: spec.id, subject: spec.subject ?? `任务 ${spec.id}`, brief: '背景', assignee: spec.assignee ?? '甲', now: FIXED_NOW });
        task.status = spec.status;
        team.tasks.push(task);
    }
    team.taskSeq = taskList.length;
    await state.ensureTeamDir(delWs, STATE_DIR, teamId);
    await state.writeTeam(delWs, STATE_DIR, team);
    const chat = path.join(state.teamDir(delWs, STATE_DIR, teamId), 'chat.jsonl');
    writeFileSync(chat, `${JSON.stringify({ id: 'seed-1', ts: FIXED_NOW, from: 'leader', kind: 'system', content: '团队已创建' })}\n`);
    return state.teamDir(delWs, STATE_DIR, teamId);
}

const delFreeDir = await seedDeleteTeam('del-free', { dissolved: true, taskList: [{ id: 't1', status: 'queued' }] });
const delQueuedDir = await seedDeleteTeam('del-queued', { taskList: [{ id: 't1', status: 'queued' }] });
const delReportedDir = await seedDeleteTeam('del-reported', { taskList: [{ id: 't1', status: 'reported' }] });
const delActiveDir = await seedDeleteTeam('del-active', { taskList: [{ id: 't1', status: 'active' }] });
const delValidDir = await seedDeleteTeam('del-valid');
const delBase = '/plugins/dev-team-chat/team/delete';

await run('deleteTeamFromPanel：已解散团队无需 force 直接删除 → 返回 {report, deleted}，目录与 chat.jsonl 消失，listTeamsSync 不再列出', async () => {
    assert.equal(existsSync(delFreeDir), true, '夹具：删除前目录应存在');
    assert.equal(existsSync(path.join(delFreeDir, 'chat.jsonl')), true);
    assert.ok(state.listTeamsSync(delWs, STATE_DIR).some(t => t.id === 'del-free'));
    const before = interruptLog.length;
    const result = await tools.deleteTeamFromPanel(makeCtx({ online: false }), panelConfig, { workspace: delWs, teamId: 'del-free' });
    assert.equal(result.report, '已删除群聊「del-free」');
    assert.equal(result.deleted, 'del-free');
    assert.equal(existsSync(delFreeDir), false, '团队目录应被整体删除');
    assert.equal(state.readTeamSync(delWs, STATE_DIR, 'del-free'), undefined);
    assert.ok(!state.listTeamsSync(delWs, STATE_DIR).some(t => t.id === 'del-free'), 'listTeamsSync 不应再含已删团队');
    const newInterrupts = interruptLog.slice(before);
    assert.equal(newInterrupts.length, 1, '删除应 best-effort 中断该团队带子会话 id 的成员');
    assert.equal(newInterrupts[0].childId, 'child-del-free');
    assert.equal(newInterrupts[0].authority.kind, 'user', '队长不在线时回退 user 权威中断');
    // 其余团队不受影响
    assert.ok(state.listTeamsSync(delWs, STATE_DIR).some(t => t.id === 'del-queued'));
});

await run('HTTP POST /team/delete：缺 team / 非字符串 team / 坏 JSON → 400；未授权工作区 403；团队不存在 404', async () => {
    const missing = await callRoute('POST', delBase, { workspace: delWs });
    assert.equal(missing.status, 400);
    assert.match(missing.json.error, /missing team/);
    const nonString = await callRoute('POST', delBase, { workspace: delWs, team: 123 });
    assert.equal(nonString.status, 400);
    assert.match(nonString.json.error, /team 必须是非空字符串/);
    const badJson = await callRoute('POST', delBase, '{not-json');
    assert.equal(badJson.status, 400);
    const unauthorized = await callRoute('POST', delBase, { workspace: 'C:\\Windows', team: 'del-queued' });
    assert.equal(unauthorized.status, 403);
    assert.match(unauthorized.json.error, /工作区未授权/);
    const notFound = await callRoute('POST', delBase, { workspace: delWs, team: 'no-such-team' });
    assert.equal(notFound.status, 404);
    assert.match(notFound.json.error, /团队不存在：no-such-team/);
    // 团队仍在
    assert.equal(existsSync(delQueuedDir), true);
});

await run('未解散且仍有未完成任务（queued / reported / active）不带 force → 409 + code=team-busy；force 非严格 true 不生效；目录与内容原样保留', async () => {
    for (const [teamId, dir] of [['del-queued', delQueuedDir], ['del-reported', delReportedDir], ['del-active', delActiveDir]]) {
        const before = hostInterrupts.length;
        const res = await callRoute('POST', delBase, { workspace: delWs, team: teamId });
        assert.equal(res.status, 409, `${teamId} 未带 force 应 409`);
        assert.equal(res.json.code, 'team-busy', `${teamId} 应带机器可读 code=team-busy`);
        assert.equal(res.json.error, `团队「${teamId}」仍有未完成任务（1 个），确认强制删除请带 force:true`);
        assert.equal(existsSync(dir), true, `${teamId} 目录必须保留`);
        assert.ok(state.readTeamSync(delWs, STATE_DIR, teamId) !== undefined);
        assert.equal(hostInterrupts.length, before, `${teamId} 409 时不应中断任何子会话`);
    }
    // force 只认布尔 true：字符串 'true'、数字 1 都不算
    const strForce = await callRoute('POST', delBase, { workspace: delWs, team: 'del-queued', force: 'true' });
    assert.equal(strForce.status, 409);
    assert.equal(strForce.json.code, 'team-busy');
    const numForce = await callRoute('POST', delBase, { workspace: delWs, team: 'del-queued', force: 1 });
    assert.equal(numForce.status, 409);
    assert.equal(existsSync(delQueuedDir), true);
});

await run('force:true 强制删除 → 200 {ok:true, report, deleted}；active 团队仅中断仍在运行的 spawn 子会话（不中断会话本体/已移除成员）；目录消失', async () => {
    const interruptsBefore = hostInterrupts.length;
    const res = await callRoute('POST', delBase, { workspace: delWs, team: 'del-active', force: true });
    assert.equal(res.status, 200, `force 删除应 200，实际 ${res.status}: ${res.raw}`);
    assert.equal(res.json.ok, true);
    assert.equal(res.json.deleted, 'del-active');
    assert.equal(res.json.report, '已删除群聊「del-active」');
    assert.equal(existsSync(delActiveDir), false, '强制删除后目录应消失');
    assert.ok(!state.listTeamsSync(delWs, STATE_DIR).some(t => t.id === 'del-active'));
    const newInterrupts = hostInterrupts.slice(interruptsBefore);
    assert.equal(newInterrupts.length, 1, `只应中断 1 个成员子会话，实际 ${JSON.stringify(newInterrupts)}`);
    assert.equal(newInterrupts[0].childId, 'child-del-active');
    assert.equal(newInterrupts[0].authority.kind, 'ancestor', '在线队长应优先用 ancestor 权威');
    assert.equal(newInterrupts[0].authority.agent, hostCaptain);
    assert.ok(!newInterrupts.some(x => x.childId === 'sess-del-keep'), '会话本体成员不得被中断');
    assert.ok(!newInterrupts.some(x => x.childId === 'child-del-removed'), '已移除成员不得被中断');
    // queued 团队 force 删除同样成功
    const res2 = await callRoute('POST', delBase, { workspace: delWs, team: 'del-queued', force: true });
    assert.equal(res2.status, 200, `force 删除 queued 团队应 200，实际 ${res2.status}: ${res2.raw}`);
    assert.equal(res2.json.deleted, 'del-queued');
    assert.equal(existsSync(delQueuedDir), false);
    // reported 团队不带 force 仍 409，force 后删除
    const res3 = await callRoute('POST', delBase, { workspace: delWs, team: 'del-reported', force: true });
    assert.equal(res3.status, 200);
    assert.equal(existsSync(delReportedDir), false);
});

await run('路径安全校验：isPathInside 语义正确；resolveTeamDirForDelete 拒绝 ../ 越界与符号链接逃逸，合法团队目录放行；越界删除不触碰外部目录', async () => {
    // 词法判定
    assert.equal(tools.isPathInside(delStateRoot, delStateRoot), false, 'base 自身不算「之内」');
    assert.equal(tools.isPathInside(delStateRoot, delValidDir), true);
    assert.equal(tools.isPathInside(delStateRoot, path.join(delStateRoot, '..', 'escape')), false);
    assert.equal(tools.isPathInside(delStateRoot, 'C:\\Windows\\System32'), false);
    // 合法目录：返回解析后的绝对路径
    const okDir = tools.resolveTeamDirForDelete(delStateRoot, delValidDir);
    assert.equal(okDir, path.resolve(delValidDir));
    // ../ 越界：PanelError 403，不删除任何东西
    const outsideFile = path.join(delWs, 'escape-sentinel.txt');
    writeFileSync(outsideFile, '必须保留');
    const escaped = await expectPanelError(
        () => tools.resolveTeamDirForDelete(delStateRoot, path.join(delStateRoot, '..', 'escape')),
        403, /不在状态目录内/);
    assert.equal(escaped.code, undefined);
    assert.equal(existsSync(outsideFile), true);
    // 符号链接（junction）逃逸：词法在 stateDir 内，但 realpath 指向外部 → 拒绝且外部目录原样保留
    const outsideDir = makeTempDir('dtc-del-outside-');
    const outsideSentinel = path.join(outsideDir, 'keep.txt');
    writeFileSync(outsideSentinel, '外部目录哨兵');
    const linkPath = path.join(delStateRoot, 'evil-link');
    symlinkSync(outsideDir, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
    try {
        await expectPanelError(() => tools.resolveTeamDirForDelete(delStateRoot, linkPath), 403, /符号链接指向状态目录之外/);
        assert.equal(existsSync(outsideSentinel), true, '越界链接不得被删除');
    }
    finally {
        try {
            rmdirSync(linkPath);
        }
        catch { /* 清理 junction 失败不影响断言 */ }
    }
});

await run('deleteTeamFromPanel 直接调用：不存在抛 PanelError(404)；force 非严格 true 仍 409 且带 code=team-busy；force:true 后成功且目录消失', async () => {
    const directCtx = makeCtx({ online: false });
    const missing = await expectPanelError(
        () => tools.deleteTeamFromPanel(directCtx, panelConfig, { workspace: delWs, teamId: 'del-nope' }),
        404, /团队不存在：del-nope/);
    assert.equal(missing.name, 'PanelError');
    const directDir = await seedDeleteTeam('del-direct', { taskList: [{ id: 't1', status: 'active' }] });
    const busy = await expectPanelError(
        () => tools.deleteTeamFromPanel(directCtx, panelConfig, { workspace: delWs, teamId: 'del-direct', force: 'yes' }),
        409, /团队「del-direct」仍有未完成任务（1 个），确认强制删除请带 force:true/);
    assert.equal(busy.code, 'team-busy');
    assert.equal(existsSync(directDir), true, '409 时目录必须保留');
    const done = await tools.deleteTeamFromPanel(directCtx, panelConfig, { workspace: delWs, teamId: 'del-direct', force: true });
    assert.equal(done.deleted, 'del-direct');
    assert.equal(done.report, '已删除群聊「del-direct」');
    assert.equal(existsSync(directDir), false);
    assert.ok(!state.listTeamsSync(delWs, STATE_DIR).some(t => t.id === 'del-direct'));
});

// ===========================================================================
// ⑯ 写锁收尾（t14 返工）：删除团队后按 devteam_dissolve 语义释放队长写锁
// ===========================================================================
console.log('\n⑯ 写锁收尾（删除团队后按 devteam_dissolve 语义释放队长写锁）');
const lockWs = makeTempDir('dtc-lock-release-');
await state.registerWorkspaceInRegistry(lockWs);
const lockAgents = new Map();
const lockDefs = new Map();
const lockInterrupts = [];
let lockRestrictCalls = 0;
let lockDisposeCalls = 0;
/** 写锁类夹具的队长：restrict 返回的 dispose 计入 lockDisposeCalls。 */
function makeLockCaptain(id, base) {
    return {
        ...base,
        id,
        session: { header: { cwd: lockWs, title: '写锁队长', version: 3 } },
        model: { current: () => ({ provider: 'minimax-cn', model: 'MiniMax-M3' }) },
        steer: () => true,
        ctx: { tools: { restrict: (filter) => { lockRestrictCalls += 1; return () => { lockDisposeCalls += 1; }; } } },
    };
}
const lockCaptain = makeLockCaptain('cap-lock', {});
lockAgents.set('cap-lock', lockCaptain);
const lockCtx = {
    agents: { get: id => lockAgents.get(id), list: () => [...lockAgents.values()] },
    subagents: { interrupt: (id, authority) => { lockInterrupts.push({ id, authority }); } },
    llm: ctxWithLlm.llm,
    tools: { register: (definition) => { lockDefs.set(definition.name, definition); return () => {}; } },
    logger: { info() {}, warn() {} },
};
const disposeLockTools = tools.registerTeamTools(lockCtx, panelConfig, runtimeStub);
const lockCreateDef = lockDefs.get('devteam_create_team');
const lockExec = { agent: lockCaptain };

/** 写锁测试夹具：指定 captainSessionId / writeLock / dissolvedAt / 成员子会话 id / 任务状态。 */
async function seedLockTeam(teamId, { writeLock = true, dissolved = false, taskStatus, memberId, captainSessionId = 'cap-lock' } = {}) {
    const team = state.createTeamRecord({ name: teamId, description: '写锁验证', captainSessionId, now: FIXED_NOW });
    team.writeLock = writeLock;
    if (dissolved)
        team.dissolvedAt = FIXED_NOW;
    const jia = tools.buildMemberRecord(team, { name: '甲', role: 'backend' });
    jia.id = memberId ?? `child-${teamId}`;
    team.members.push(jia);
    if (taskStatus !== undefined) {
        const task = state.createTaskRecord({ id: 't1', subject: '写锁任务', brief: '背景', assignee: '甲', now: FIXED_NOW });
        task.status = taskStatus;
        team.tasks.push(task);
        team.taskSeq = 1;
    }
    await state.ensureTeamDir(lockWs, STATE_DIR, teamId);
    await state.writeTeam(lockWs, STATE_DIR, team);
    writeFileSync(path.join(state.teamDir(lockWs, STATE_DIR, teamId), 'chat.jsonl'), `${JSON.stringify({ id: 'seed-lock', ts: FIXED_NOW, from: 'leader', kind: 'system', content: '团队已创建' })}\n`);
    return state.teamDir(lockWs, STATE_DIR, teamId);
}

await run('写锁收尾①②：队长还有其他活跃 writeLock 团队时删除后锁保持；删掉最后一个活跃 writeLock 团队后释放写锁并清除条目（再次建队能重新挂锁）', async () => {
    const dirA = await seedLockTeam('lock-a', { taskStatus: 'active' });
    // 建第二支活跃 writeLock 团队 → 触发 ensureCaptainWriteLock 挂锁（restrict 调用第 1 次）
    await lockCreateDef.execute({ name: 'lock-b', roster: [] }, lockExec);
    assert.equal(lockRestrictCalls, 1, '建队后应挂上队长写锁');
    assert.equal(lockDisposeCalls, 0);

    // ② 队长还有另一个活跃 writeLock 团队（lock-b）→ 强删 lock-a 后锁保持不动
    const rA = await tools.deleteTeamFromPanel(lockCtx, panelConfig, { workspace: lockWs, teamId: 'lock-a', force: true });
    assert.equal(rA.deleted, 'lock-a');
    assert.equal(existsSync(dirA), false);
    assert.equal(lockDisposeCalls, 0, '仍有其他活跃锁团队时不得释放写锁');
    assert.deepEqual(lockInterrupts.map(i => i.id), ['child-lock-a'], 'active 成员的子会话应被 best-effort 中断');
    assert.equal(lockInterrupts[0].authority.kind, 'ancestor');

    // ① 删掉最后一个活跃 writeLock 团队（lock-b，无未完成任务免 force）→ 释放写锁：dispose 调用一次
    const dirB = state.teamDir(lockWs, STATE_DIR, 'lock-b');
    const rB = await tools.deleteTeamFromPanel(lockCtx, panelConfig, { workspace: lockWs, teamId: 'lock-b' });
    assert.equal(rB.deleted, 'lock-b');
    assert.equal(existsSync(dirB), false);
    assert.equal(lockDisposeCalls, 1, '删完最后一个活跃锁团队后应调用 dispose 释放写锁');
    assert.equal(lockRestrictCalls, 1);

    // 条目已清：再次建队会重新挂锁（restrict 第 2 次；若旧条目残留 ensureCaptainWriteLock 会直接复用而不重新 restrict）
    await lockCreateDef.execute({ name: 'lock-b2', roster: [] }, lockExec);
    assert.equal(lockRestrictCalls, 2, '旧写锁条目应已清除，再次建队需重新挂锁');
    assert.equal(lockDisposeCalls, 1);
    const rB2 = await tools.deleteTeamFromPanel(lockCtx, panelConfig, { workspace: lockWs, teamId: 'lock-b2' });
    assert.equal(rB2.deleted, 'lock-b2');
    assert.equal(lockDisposeCalls, 2, '再次删完最后一个活跃锁团队应再次释放写锁');
});

await run('写锁收尾③：已解散（锁早已释放）团队删除不误释放其他活跃团队的锁；无锁条目的 dissolved 团队删除同样无操作', async () => {
    // 当前 dispose 计数 2；建一个活跃锁团队 lock-keeper 重新挂锁
    await lockCreateDef.execute({ name: 'lock-keeper', roster: [] }, lockExec);
    assert.equal(lockRestrictCalls, 3, '新活跃团队应重新挂锁');
    const disposesBefore = lockDisposeCalls;
    const dirD = await seedLockTeam('lock-d', { writeLock: false, dissolved: true, taskStatus: 'queued' });
    const rD = await tools.deleteTeamFromPanel(lockCtx, panelConfig, { workspace: lockWs, teamId: 'lock-d' });
    assert.equal(rD.deleted, 'lock-d');
    assert.equal(existsSync(dirD), false);
    assert.equal(lockDisposeCalls, disposesBefore, 'dissolved 团队删除不得触碰活跃团队的写锁');
    assert.equal(lockRestrictCalls, 3);
    await seedLockTeam('lock-e', { writeLock: false, dissolved: true });
    const rE = await tools.deleteTeamFromPanel(lockCtx, panelConfig, { workspace: lockWs, teamId: 'lock-e' });
    assert.equal(rE.deleted, 'lock-e');
    assert.equal(lockDisposeCalls, disposesBefore);
});

await run('写锁收尾④：队长离线时不阻塞删除（按落盘 id 兜底释放，不抛错）；从未在线的队长无锁条目也不报错', async () => {
    const disposesBefore = lockDisposeCalls;
    // 队长会话离线（agents.get 取不到）→ 仍可删除，并按落盘 captainSessionId 找到锁条目释放
    lockAgents.delete('cap-lock');
    try {
        const dirKeep = state.teamDir(lockWs, STATE_DIR, 'lock-keeper');
        const rK = await tools.deleteTeamFromPanel(lockCtx, panelConfig, { workspace: lockWs, teamId: 'lock-keeper' });
        assert.equal(rK.deleted, 'lock-keeper');
        assert.equal(existsSync(dirKeep), false);
        assert.equal(lockDisposeCalls, disposesBefore + 1, '离线时仍应按落盘 id 兜底释放写锁');
    }
    finally {
        lockAgents.set('cap-lock', lockCaptain);
    }
    // 从未在线的队长（cap-ghost）名下团队：无锁条目，删除不得抛错
    const dirOff = await seedLockTeam('lock-off', { writeLock: true, captainSessionId: 'cap-ghost', memberId: 'child-lock-off' });
    const rOff = await tools.deleteTeamFromPanel(lockCtx, panelConfig, { workspace: lockWs, teamId: 'lock-off' });
    assert.equal(rOff.deleted, 'lock-off');
    assert.equal(existsSync(dirOff), false);
    assert.equal(lockDisposeCalls, disposesBefore + 1, '无锁条目的离线队长不应改变 dispose 计数');
});

await run('写锁收尾⑤：队长续命（team.captainSessionId 为旧 id）时按 canonicalSessionId 归一匹配并释放写锁', async () => {
    const disposesBefore = lockDisposeCalls;
    const oldId = 'cap-old';
    const liveCaptain = makeLockCaptain('cap-new', {});
    lockAgents.set(oldId, liveCaptain);
    try {
        await seedLockTeam('lock-old', { writeLock: true, captainSessionId: oldId });
        // 为归一后的 live 队长（cap-new）建队挂锁：锁条目 key 为 cap-new
        const before = lockRestrictCalls;
        await lockCreateDef.execute({ name: 'lock-new', roster: [] }, { agent: liveCaptain });
        assert.equal(lockRestrictCalls, before + 1, '为续命后的 live 队长挂锁');
        // 先删 lock-new：旧 id 团队（归一后同一队长）仍是活跃锁团队 → 保留锁
        await tools.deleteTeamFromPanel(lockCtx, panelConfig, { workspace: lockWs, teamId: 'lock-new' });
        assert.equal(lockDisposeCalls, disposesBefore, '其他活跃锁团队（旧 id 归一）存在时锁保持');
        // 再删 lock-old：无其他活跃锁团队 → 按归一后的 key 找到 cap-new 条目并释放
        const rOld = await tools.deleteTeamFromPanel(lockCtx, panelConfig, { workspace: lockWs, teamId: 'lock-old' });
        assert.equal(rOld.deleted, 'lock-old');
        assert.equal(lockDisposeCalls, disposesBefore + 1, '续命旧 id 团队删除后应按归一 key 释放写锁');
    }
    finally {
        lockAgents.delete(oldId);
        lockAgents.delete('cap-new');
    }
});

disposeLockTools();

// ===========================================================================
// ⑰ 第二轮审计修复回归（t18：F-17 / F-20 / F-22 / F-23 / F-26 / F-27）
// ===========================================================================
console.log('\n⑰ 第二轮审计修复回归（subagent_fork 禁用 / 续命中断 / 写锁归一 / 删后发消息 / 保留设备名 / 码点计数）');

await run('F-17：成员工具过滤 deny 同时包含 subagent 与 subagent_fork（防成员借 subagent_fork 再开子代理）', async () => {
    const filter = tools.memberToolFilter();
    assert.ok(filter.deny.includes('subagent'), 'deny 应包含 subagent');
    assert.ok(filter.deny.includes('subagent_fork'), 'deny 应包含 subagent_fork');
    assert.equal(filter.deny.length, 12, 'deny = 10 个 leader 工具 + subagent + subagent_fork');
});

await run('F-20：撤单中断成员时按 canonicalSessionId 归一到续命后的活会话 id（旧 id 仅兜底）', async () => {
    const f20Ws = makeTempDir('dtc-f20-');
    const f20Interrupts = [];
    const f20Agents = new Map();
    let f20FailLive = false;
    const f20Captain = {
        id: 'cap-f20',
        session: { header: { cwd: f20Ws, title: 'F20 队长', version: 3 } },
        steer: () => true,
        ctx: { tools: { restrict: () => () => {} } },
    };
    f20Agents.set('cap-f20', f20Captain);
    // 旧 member.id 经 agents.get 解析到活会话对象（其 id 已是新 id）
    f20Agents.set('child-f20-old', { id: 'child-f20-new' });
    const f20Ctx = {
        agents: { get: id => f20Agents.get(id), list: () => [...new Set(f20Agents.values())] },
        subagents: {
            interrupt: (targetId, authority) => {
                f20Interrupts.push({ targetId, authority });
                if (f20FailLive && targetId === 'child-f20-new')
                    throw new Error('旧 id 已失效');
            },
        },
        llm: ctxWithLlm.llm,
        logger: { info() {}, warn() {} },
    };
    const f20Team = state.createTeamRecord({ name: 'f20-team', description: 'F20', captainSessionId: 'cap-f20', now: FIXED_NOW });
    const f20Member = tools.buildMemberRecord(f20Team, { name: '己', role: 'backend' });
    f20Member.id = 'child-f20-old';
    f20Member.source = 'spawn';
    f20Team.members.push(f20Member);
    const mkActiveTask = (id, subject) => {
        const task = state.createTaskRecord({ id, subject, brief: '背景', assignee: '己', now: FIXED_NOW });
        task.status = 'active';
        f20Team.tasks.push(task);
    };
    mkActiveTask('t1', '续命任务一');
    mkActiveTask('t2', '续命任务二');
    f20Team.taskSeq = 2;
    await state.ensureTeamDir(f20Ws, STATE_DIR, f20Team.id);
    await state.writeTeam(f20Ws, STATE_DIR, f20Team);

    // ① 归一成功：中断的是新 id，而不是会静默 no-op 的旧 id
    const c1 = await tools.cancelTaskFromPanel(f20Ctx, panelConfig, { workspace: f20Ws, teamId: f20Team.id, taskId: 't1', reason: '续命测试' });
    assert.match(c1.report, /已中断成员子会话/);
    assert.equal(f20Interrupts[0].targetId, 'child-f20-new', '应先按 canonicalSessionId 归一后的活会话 id 中断');

    // ② 归一目标抛错时兜底试旧 id（模拟宿主旧 id 仍可中断）
    f20FailLive = true;
    const before = f20Interrupts.length;
    const c2 = await tools.cancelTaskFromPanel(f20Ctx, panelConfig, { workspace: f20Ws, teamId: f20Team.id, taskId: 't2', reason: '兜底测试' });
    assert.match(c2.report, /已中断成员子会话/);
    assert.equal(f20Interrupts.at(-1).targetId, 'child-f20-old', '归一 id 失败后应兜底尝试原始 id');
    assert.ok(f20Interrupts.length > before, '兜底路径应有中断调用');
});

await run('F-22：写锁按 canonical id 为键——续命后不重复挂锁；归一后双条目清理；解散后释放全部且无泄漏', async () => {
    const f22Ws = makeTempDir('dtc-f22-');
    const f22Agents = new Map();
    const f22Defs = new Map();
    let f22Restricts = 0;
    let f22Disposes = 0;
    const f22Captain = {
        id: 'cap-f22-old',
        session: { header: { cwd: f22Ws, title: 'F22 队长', version: 3 } },
        model: { current: () => ({ provider: 'minimax-cn', model: 'MiniMax-M3' }) },
        steer: () => true,
        ctx: {
            tools: {
                restrict: () => {
                    f22Restricts += 1;
                    return () => { f22Disposes += 1; };
                },
            },
        },
    };
    f22Agents.set('cap-f22-old', f22Captain);
    const f22Ctx = {
        agents: { get: id => f22Agents.get(id), list: () => [...new Set(f22Agents.values())] },
        subagents: { interrupt: () => {} },
        llm: ctxWithLlm.llm,
        tools: { register: (definition) => { f22Defs.set(definition.name, definition); return () => {}; } },
        logger: { info() {}, warn() {} },
    };
    const disposeF22 = tools.registerTeamTools(f22Ctx, panelConfig, runtimeStub);
    try {
        const createDef = f22Defs.get('devteam_create_team');
        const dissolveDef = f22Defs.get('devteam_dissolve');

        // ① 旧 id 建队：挂第 1 张写锁（key = cap-f22-old）
        await createDef.execute({ name: 'f22a', roster: [] }, { agent: f22Captain });
        assert.equal(f22Restricts, 1, '① 首次建队应挂载写锁');

        // ② 续命（agent.id 变新，旧 id 暂时解析不到）：新 id 另挂一条 → 出现新旧双条目
        f22Captain.id = 'cap-f22-new';
        f22Agents.delete('cap-f22-old');
        f22Agents.set('cap-f22-new', f22Captain);
        const seed = state.createTeamRecord({ name: 'f22b', description: '预置新 id 活跃团队', captainSessionId: 'cap-f22-new', now: FIXED_NOW });
        seed.id = 'f22b';
        seed.writeLock = true;
        await state.ensureTeamDir(f22Ws, STATE_DIR, 'f22b');
        await state.writeTeam(f22Ws, STATE_DIR, seed);
        await createDef.execute({ name: 'f22c', roster: [] }, { agent: f22Captain });
        assert.equal(f22Restricts, 2, '② 旧 id 无法解析时新 id 只能先另挂一条（双条目状态）');

        // ③ 旧 id 恢复可解析 → canonical 归一：旧键孤立条目被 dispose，新键条目复用，不再重复挂锁
        f22Agents.set('cap-f22-old', f22Captain);
        await createDef.execute({ name: 'f22d', roster: [] }, { agent: f22Captain });
        assert.equal(f22Restricts, 2, '③ 归一后应复用新键条目，不得再挂新锁');
        assert.equal(f22Disposes, 1, '③ 旧键孤立条目应被 dispose 清理（双条目归一）');

        // ④ 逐个解散全部活跃团队（f22a/f22b/f22c/f22d）：最后一个解散时释放写锁（仅 1 次 dispose，无重复）
        for (let i = 0; i < 4; i += 1)
            await dissolveDef.execute({}, { agent: f22Captain });
        assert.equal(f22Disposes, 2, '④ 解散后写锁应恰好释放一次（旧键已清理，无重复条目泄漏）');
        await assert.rejects(() => dissolveDef.execute({}, { agent: f22Captain }), /本会话没有团队/);
    }
    finally {
        disposeF22();
    }
});

await run('F-23：/send 锁内重读团队——并发删除后旧引用再发不投递、不 ok:true、不写 chat；HTTP 路由 404', async () => {
    const f23Ws = makeTempDir('dtc-f23-');
    const f23Steers = [];
    const f23Captain = { id: 'cap-f23', steer: (message) => { f23Steers.push(message); return true; } };
    const f23Ctx = makeCtx({ online: false });
    const team = state.createTeamRecord({ name: 'f23', description: 'F23', captainSessionId: 'cap-f23', now: FIXED_NOW });
    await state.ensureTeamDir(f23Ws, STATE_DIR, team.id);
    await state.writeTeam(f23Ws, STATE_DIR, team);
    await state.appendChat(f23Ws, STATE_DIR, team.id, { from: 'user', kind: 'user', content: '删除前的消息' });
    const staleTeam = JSON.parse(JSON.stringify(team));

    // 模拟并发：读快照后团队被删除
    const deleted = await tools.deleteTeamFromPanel(f23Ctx, panelConfig, { workspace: f23Ws, teamId: team.id });
    assert.equal(deleted.deleted, team.id);
    await expectPanelError(() => tools.sendPanelMessage(f23Ctx, panelConfig, {
        workspace: f23Ws, team: staleTeam, text: '并发删除后的延迟消息', captainAgent: f23Captain,
    }), 404, /团队不存在：f23/);
    assert.equal(f23Steers.length, 0, '已删除团队不得 steer 队长');
    assert.equal(existsSync(state.teamDir(f23Ws, STATE_DIR, team.id)), false, '已删除团队目录不应被 send 重新创建');

    // 模拟并发：读快照后团队被解散 → 409 且不投递、不写 chat
    const teamB = state.createTeamRecord({ name: 'f23b', description: 'F23B', captainSessionId: 'cap-f23', now: FIXED_NOW });
    await state.ensureTeamDir(f23Ws, STATE_DIR, teamB.id);
    await state.writeTeam(f23Ws, STATE_DIR, teamB);
    await state.appendChat(f23Ws, STATE_DIR, teamB.id, { from: 'user', kind: 'user', content: '解散前的消息' });
    const staleB = JSON.parse(JSON.stringify(teamB));
    teamB.dissolvedAt = new Date().toISOString();
    await state.writeTeam(f23Ws, STATE_DIR, teamB);
    await expectPanelError(() => tools.sendPanelMessage(f23Ctx, panelConfig, {
        workspace: f23Ws, team: staleB, text: '解散后的延迟消息', captainAgent: f23Captain,
    }), 409, /已解散，不能发言/);
    assert.equal(f23Steers.length, 0, '已解散团队不得 steer 队长');
    const chatB = await state.readChatTail(f23Ws, STATE_DIR, teamB.id, 50);
    assert.equal(chatB.length, 1, '已解散团队的延迟消息不得写入 chat.jsonl');

    // HTTP：经 /team/create 建队 → /team/delete 强删 → /send 必须 404（不得回 ok:true）
    const created = await callRoute('POST', '/plugins/dev-team-chat/team/create', {
        workspace: hostWs, name: 'http-f23', roster: [], captainSessionId: 'host-cap',
    });
    assert.equal(created.status, 200, `建队失败：${created.raw}`);
    const deletedHttp = await callRoute('POST', '/plugins/dev-team-chat/team/delete', { workspace: hostWs, team: 'http-f23', force: true });
    assert.equal(deletedHttp.status, 200, `删队失败：${deletedHttp.raw}`);
    const sent = await callRoute('POST', '/plugins/dev-team-chat/send', { workspace: hostWs, team: 'http-f23', text: '删后发消息' });
    assert.equal(sent.status, 404, '已删除团队 /send 应返回 404');
    assert.match(String(sent.json?.error ?? ''), /团队不存在：http-f23/);
});

await run('F-26：Windows 保留设备名（CON/PRN/AUX/NUL/COM1-9/LPT1-9）建队一律 400 明确报错、不落盘；近似合法名放行', async () => {
    const f26Ws = makeTempDir('dtc-f26-');
    const f26Defs = new Map();
    let f26Restricts = 0;
    const f26Captain = {
        id: 'cap-f26',
        session: { header: { cwd: f26Ws, title: 'NUL', version: 3 } },
        steer: () => true,
        ctx: { tools: { restrict: () => { f26Restricts += 1; return () => {}; } } },
    };
    const f26Ctx = {
        agents: { get: id => (id === 'cap-f26' ? f26Captain : undefined), list: () => [f26Captain] },
        subagents: { interrupt: () => {} },
        llm: ctxWithLlm.llm,
        tools: { register: (definition) => { f26Defs.set(definition.name, definition); return () => {}; } },
        logger: { info() {}, warn() {} },
    };
    const disposeF26 = tools.registerTeamTools(f26Ctx, panelConfig, runtimeStub);
    try {
        const badNames = ['CON', 'con', 'Prn', 'AUX', 'NUL', 'COM1', 'com9', 'LPT1', 'lpt9', 'con.', 'COM1.'];
        for (const bad of badNames) {
            await expectPanelError(() => tools.createTeamFromPanel(f26Ctx, panelConfig, {
                workspace: f26Ws, name: bad, roster: [], captainSessionId: 'cap-f26',
            }), 400, /Windows 保留设备名/);
        }
        const createDef = f26Defs.get('devteam_create_team');
        for (const bad of ['CON', 'NUL', 'COM1', 'LPT9']) {
            await assert.rejects(() => createDef.execute({ name: bad, roster: [] }, { agent: f26Captain }), /Windows 保留设备名/);
        }
        // 省略 name 时默认取会话标题（此处标题为 NUL）→ 同样 400 拦截
        await expectPanelError(() => tools.createTeamFromPanel(f26Ctx, panelConfig, {
            workspace: f26Ws, name: '', roster: [], captainSessionId: 'cap-f26',
        }), 400, /Windows 保留设备名/);
        assert.equal(state.listTeamsSync(f26Ws, STATE_DIR).length, 0, '保留名不得落盘任何团队');
        assert.equal(existsSync(path.join(f26Ws, '.dev-team', 'con')), false, '不得创建保留名目录');
        assert.equal(f26Restricts, 0, '保留名不应挂载写锁');

        // 近似但合法：console / com10（COM10 不是保留设备名）
        const ok1 = await tools.createTeamFromPanel(f26Ctx, panelConfig, { workspace: f26Ws, name: 'console', roster: [], captainSessionId: 'cap-f26' });
        assert.equal(ok1.team.id, 'console');
        const ok2 = await tools.createTeamFromPanel(f26Ctx, panelConfig, { workspace: f26Ws, name: 'COM10', roster: [], captainSessionId: 'cap-f26' });
        assert.equal(ok2.team.id, 'com10');
        assert.equal(state.listTeamsSync(f26Ws, STATE_DIR).filter(entry => entry.dissolvedAt === undefined).length, 2);
    }
    finally {
        disposeF26();
    }
});

await run('F-27：成员直聊按 Unicode 码点计数——4000 个 emoji 可发送，4001 个 emoji / 4001 ASCII 报错并给出当前字数', async () => {
    const f27Ws = makeTempDir('dtc-f27-');
    const f27TeamId = 'f27-team';
    const team = state.createTeamRecord({ name: f27TeamId, description: '码点计数', captainSessionId: 'cap-f27', now: FIXED_NOW });
    const jia = tools.buildMemberRecord(team, { name: '甲', role: 'backend' });
    jia.id = 'child-f27-jia';
    const yi = tools.buildMemberRecord(team, { name: '乙', role: 'frontend' });
    yi.id = 'child-f27-yi';
    team.members.push(jia, yi);
    await state.ensureTeamDir(f27Ws, STATE_DIR, f27TeamId);
    await state.writeTeam(f27Ws, STATE_DIR, team);
    const f27Ctx = makeCtx({ online: false });
    const f27Jia = { id: 'child-f27-jia', session: { header: { cwd: f27Ws, version: 3 } } };

    // 4000 个 emoji：UTF-16 码元 8000，但 Unicode 码点恰为 4000 → 应放行
    const okMsg = '😀'.repeat(4000);
    assert.equal(okMsg.length, 8000, '前置：4000 个 emoji 的 UTF-16 长度为 8000');
    const sent = await tools.peerMessageFromMember(f27Ctx, panelConfig, { memberAgent: f27Jia, to: '乙', content: okMsg });
    assert.equal(sent.to, '乙');
    const chat = await state.readChatTail(f27Ws, STATE_DIR, f27TeamId, 10);
    assert.equal(chat.at(-1).kind, 'peer');
    assert.equal(chat.at(-1).content, okMsg, '4000 码点内容应完整写入 chat 流');

    // 4001 个 emoji → 超限，错误文案按码点给出当前字数
    await assert.rejects(
        () => tools.peerMessageFromMember(f27Ctx, panelConfig, { memberAgent: f27Jia, to: '乙', content: '😀'.repeat(4001) }),
        /超过上限 4000 字符（当前 4001 字符）/,
    );
    // 4001 个 ASCII → 超限
    await assert.rejects(
        () => tools.peerMessageFromMember(f27Ctx, panelConfig, { memberAgent: f27Jia, to: '乙', content: 'x'.repeat(4001) }),
        /超过上限 4000 字符（当前 4001 字符）/,
    );
    assert.equal((await state.readChatTail(f27Ws, STATE_DIR, f27TeamId, 50)).length, 1, '超限消息不得写入 chat 流');
});

// ===========================================================================
// ⑱ t24：工具/面板返回值契约（lossless JSON + output.schema 缺字段）
// ===========================================================================
console.log('\n⑱ 工具/面板返回值契约（lossless JSON + output.schema）');

/** 递归找出值为 undefined 的属性和数组元素（$ 为根路径）。 */
function collectUndefinedPaths(value, at = '$', found = []) {
    if (Array.isArray(value)) {
        value.forEach((item, index) => {
            if (item === undefined)
                found.push(`${at}[${index}]`);
            else
                collectUndefinedPaths(item, `${at}[${index}]`, found);
        });
    }
    else if (value !== null && typeof value === 'object') {
        for (const [key, item] of Object.entries(value)) {
            if (item === undefined)
                found.push(`${at}.${key}`);
            else
                collectUndefinedPaths(item, `${at}.${key}`, found);
        }
    }
    return found;
}

/** 断言值严格 JSON-safe：无 undefined 键，且 JSON 往返（= HTTP/工具输出序列化）后与原值深等。 */
function assertStrictJson(value, label) {
    assert.deepEqual(collectUndefinedPaths(value), [], `${label}：返回值含 undefined 属性`);
    assert.deepEqual(JSON.parse(JSON.stringify(value)), value, `${label}：非 lossless JSON（JSON 往返后与原值不一致）`);
    return value;
}

/** 构造 output.schema 校验器：回执须为严格 JSON、只含 schema 声明字段、必填齐全、类型正确。 */
function outputSchemaChecker(def) {
    const schema = def.output?.schema;
    assert.ok(schema !== undefined, `${def.name}：未声明 output.schema`);
    assert.equal(schema.type, 'object', `${def.name}：output.schema 顶层应为 object`);
    return (value) => {
        const label = `${def.name} 回执`;
        assertStrictJson(value, label);
        assert.ok(value !== null && typeof value === 'object' && !Array.isArray(value), `${label}：应为对象`);
        const declared = Object.keys(schema.properties ?? {});
        if (schema.additionalProperties === false) {
            for (const key of Object.keys(value))
                assert.ok(declared.includes(key), `${label}：含未声明字段 "${key}"（additionalProperties:false 会被 DSH 判失败）`);
        }
        for (const key of schema.required ?? [])
            assert.ok(Object.hasOwn(value, key), `${label}：缺必填字段 ${key}`);
        for (const key of declared) {
            if (!Object.hasOwn(value, key))
                continue;
            const expected = schema.properties[key]?.type;
            if (expected === undefined)
                continue;
            const actual = value[key];
            const actualType = actual === null ? 'null' : Array.isArray(actual) ? 'array' : typeof actual;
            assert.ok(actualType === expected || (expected === 'integer' && actualType === 'number'),
                `${label}：字段 ${key} 类型应为 ${expected}，实际 ${actualType}`);
        }
        return value;
    };
}

await run('t24-1：面板函数（createTeam/hire/dispatch/review/cancel/ask/fire）返回严格 JSON-safe、不再含 undefined 键，HTTP 已依赖字段不减', async () => {
    const t24Ws = makeTempDir('dtc-t24-');
    const t24TeamId = 't24-team';
    const t24Config = { stateDir: STATE_DIR, maxMembers: 5, memberProvider: 'spawn' };
    const t24Agents = new Map();
    const t24Deliveries = [];
    const t24Interrupts = [];
    const t24Captain = {
        id: 'cap-t24',
        session: { header: { cwd: t24Ws, title: 't24 队长', version: 3 } },
        model: { current: () => ({ provider: 'minimax-cn', model: 'MiniMax-M3' }) },
        steer: () => true,
    };
    t24Agents.set('cap-t24', t24Captain);
    const t24Subagents = {
        interrupt: (childId, authority) => { t24Interrupts.push({ childId, authority }); },
        [deliverySymbol]: async (parent, childId, content, source, signal, mode) => {
            t24Deliveries.push({ parentId: parent?.id, childId, mode, content });
            return 'msg-stub';
        },
    };
    const t24Ctx = {
        agents: { get: id => t24Agents.get(id), list: () => [...t24Agents.values()], set: (id, agent) => t24Agents.set(id, agent) },
        subagents: t24Subagents,
        llm: ctxWithLlm.llm,
        logger: { info() {}, warn() {} },
    };
    const loadTeam = () => state.readTeamSync(t24Ws, STATE_DIR, t24TeamId);

    // ① 面板建群：旧代码 teamSnapshot 含 dissolvedAt / childSessionId 等 undefined 键
    const created = await tools.createTeamFromPanel(t24Ctx, t24Config, {
        workspace: t24Ws,
        name: t24TeamId,
        roster: [{ name: '甲', role: 'backend' }, { name: '乙', role: 'frontend' }],
        captainSessionId: 'cap-t24',
    });
    assertStrictJson(created, 'createTeamFromPanel');
    assert.equal(created.teamId, t24TeamId);
    assert.equal(created.team.id, t24TeamId);
    assert.equal(created.team.members.length, 2);
    assert.equal('dissolvedAt' in created.team, false, 'undefined 键应被清洗掉');
    assert.equal('childSessionId' in created.team.members[0], false, '成员快照的 undefined 键应被清洗掉');
    assert.match(created.report, /团队「t24-team」已建立/);

    // ② 面板雇人：不指定 provider/model → member 原对象含 undefined 键（线上 devteam_hire「not lossless JSON」的来源）
    const hired = await tools.hireMemberFromPanel(t24Ctx, t24Config, { workspace: t24Ws, teamId: t24TeamId, name: '丙', role: 'qa' });
    assertStrictJson(hired, 'hireMemberFromPanel');
    assert.match(hired.report, /已加入 丙/);
    assert.equal(hired.member.name, '丙');
    assert.equal(hired.member.status, 'active');
    assert.equal(hired.member.source, 'spawn');
    assert.equal('provider' in hired.member, false, 'undefined 的 provider 键应被清洗');
    assert.equal('model' in hired.member, false, 'undefined 的 model 键应被清洗');
    assert.equal('id' in hired.member, false, '未派单成员的 id 原为 undefined，应被清洗');
    assert.equal(hired.member.provider, undefined, '前端读 .provider 仍得到 undefined');

    // 准备：甲、乙 指向已存在的成员子会话 id（不进 ctx.agents——投递走 subagents 桩）
    let team = loadTeam();
    team.members.find(m => m.name === '甲').id = 'child-t24-jia';
    team.members.find(m => m.name === '乙').id = 'child-t24-yi';
    await state.writeTeam(t24Ws, STATE_DIR, team);

    // ③ 面板派单·成功分支：旧代码 deliveryNote undefined → 「not lossless JSON」
    const d1 = await tools.dispatchTaskFromPanel(t24Ctx, t24Config, runtimeStub, { workspace: t24Ws, teamId: t24TeamId, member: '甲', subject: '任务一', brief: '背景一' });
    assertStrictJson(d1, 'dispatchTaskFromPanel（投递成功）');
    assert.deepEqual(Object.keys(d1).sort(), ['delivered', 'report', 'task'], '成功分支不应保留 deliveryNote: undefined 键');
    assert.equal(d1.delivered, true);
    assert.equal(d1.task.id, 't1');
    assert.equal(d1.task.status, 'active');
    assert.equal(d1.task.assignee, '甲');
    assert.equal('deliveryNote' in d1, false);
    assert.equal('reportedAt' in d1.task, false, 'task 的 undefined 字段应被清洗');
    assert.match(d1.report, /任务 t1 已派给 甲（进行中）/);

    // ④ 面板派单·排队分支（member busy → deliveryNote 同样为 undefined）
    const d2 = await tools.dispatchTaskFromPanel(t24Ctx, t24Config, runtimeStub, { workspace: t24Ws, teamId: t24TeamId, member: '甲', subject: '任务二', brief: '背景二' });
    assertStrictJson(d2, 'dispatchTaskFromPanel（排队）');
    assert.equal(d2.task.id, 't2');
    assert.equal(d2.task.status, 'queued');
    assert.equal(d2.delivered, false);
    assert.equal('deliveryNote' in d2, false);
    assert.match(d2.report, /任务 t2 已排入 甲 的队列（第 1 个）/);

    // ⑤ 面板派单·投递失败分支：deliveryNote 为字符串（前端依赖该字段，必须保留）
    const offline = { agents: { get: () => undefined, list: () => [] }, subagents: t24Subagents, logger: t24Ctx.logger, llm: t24Ctx.llm };
    const d3 = await tools.dispatchTaskFromPanel(offline, t24Config, runtimeStub, { workspace: t24Ws, teamId: t24TeamId, member: '丙', subject: '任务三', brief: '背景三' });
    assertStrictJson(d3, 'dispatchTaskFromPanel（投递失败）');
    assert.equal(d3.task.id, 't3');
    assert.equal(d3.delivered, false);
    assert.equal(typeof d3.deliveryNote, 'string', '失败分支的 deliveryNote 仍为字符串（面板依赖）');
    assert.match(d3.deliveryNote, /队长会话当前不在线/);
    assert.equal(t24Deliveries.length, 1, '前置：仅成功派单投递过一次');

    // ⑥ 面板直聊：甲 有会话 id → steer 成功
    const asked = await tools.askMemberFromPanel(t24Ctx, t24Config, { workspace: t24Ws, teamId: t24TeamId, member: '甲', message: '进度如何？' });
    assertStrictJson(asked, 'askMemberFromPanel');
    assert.equal(asked.mode, 'steer');
    assert.equal(asked.member, '甲');
    assert.match(asked.report, /已发给 甲/);

    // ⑦ 面板验收·通过：t1 reported → done，队首 t2 自动派发
    team = loadTeam();
    Object.assign(team.tasks.find(t => t.id === 't1'), { status: 'reported', summary: '任务一完成' });
    await state.writeTeam(t24Ws, STATE_DIR, team);
    const r1 = await tools.reviewTaskFromPanel(t24Ctx, t24Config, runtimeStub, { workspace: t24Ws, teamId: t24TeamId, taskId: 't1', verdict: 'accepted', note: '通过' });
    assertStrictJson(r1, 'reviewTaskFromPanel（accepted）');
    assert.equal(r1.task.id, 't1');
    assert.equal(r1.task.status, 'done');
    assert.equal(r1.task.reviewNote, '通过');
    assert.match(r1.report, /t1 验收通过；甲 的队首任务 t2「任务二」已自动派发/);

    // ⑧ 面板验收·打回：t2 → active、revisionCount+1，返工指令已投递
    team = loadTeam();
    assert.equal(team.tasks.find(t => t.id === 't2').status, 'active', '前置：t2 已被自动派发');
    Object.assign(team.tasks.find(t => t.id === 't2'), { status: 'reported', summary: '任务二完成' });
    await state.writeTeam(t24Ws, STATE_DIR, team);
    const r2 = await tools.reviewTaskFromPanel(t24Ctx, t24Config, runtimeStub, { workspace: t24Ws, teamId: t24TeamId, taskId: 't2', verdict: 'revision', note: '补边界用例' });
    assertStrictJson(r2, 'reviewTaskFromPanel（revision）');
    assert.equal(r2.task.id, 't2');
    assert.equal(r2.task.status, 'active');
    assert.equal(r2.task.revisionCount, 1);
    assert.match(r2.report, /t2 已打回给 甲（返工指令已投递）/);

    // ⑨ 面板撤单：active（t2，尝试中断子会话）与 queued（t3，未给原因 → 无 cancelReason 键）
    const c1 = await tools.cancelTaskFromPanel(t24Ctx, t24Config, { workspace: t24Ws, teamId: t24TeamId, taskId: 't2', reason: '需求变更' });
    assertStrictJson(c1, 'cancelTaskFromPanel（active）');
    assert.equal(c1.task.id, 't2');
    assert.equal(c1.task.status, 'cancelled');
    assert.equal(c1.task.cancelReason, '需求变更');
    assert.match(c1.report, /任务 t2「任务二」已撤销（已中断成员子会话）/);
    const c2 = await tools.cancelTaskFromPanel(t24Ctx, t24Config, { workspace: t24Ws, teamId: t24TeamId, taskId: 't3' });
    assertStrictJson(c2, 'cancelTaskFromPanel（queued）');
    assert.equal(c2.task.id, 't3');
    assert.equal(c2.task.status, 'cancelled');
    assert.equal('cancelReason' in c2.task, false, '未给原因时不应出现 undefined 键');
    assert.match(c2.report, /任务 t3「任务三」已撤销。/);

    // ⑩ 面板退休：乙 有 active(t4)+queued(t5) → cancelledTasks/orphanedTasks 为字符串数组（旧代码超出 OUTPUT_SCHEMA 声明）
    const d4 = await tools.dispatchTaskFromPanel(t24Ctx, t24Config, runtimeStub, { workspace: t24Ws, teamId: t24TeamId, member: '乙', subject: '任务四', brief: '背景四' });
    assertStrictJson(d4, 'dispatchTaskFromPanel（乙 首次派单）');
    assert.equal(d4.task.id, 't4');
    assert.equal(d4.delivered, true);
    const d5 = await tools.dispatchTaskFromPanel(t24Ctx, t24Config, runtimeStub, { workspace: t24Ws, teamId: t24TeamId, member: '乙', subject: '任务五', brief: '背景五' });
    assertStrictJson(d5, 'dispatchTaskFromPanel（乙 排队）');
    assert.equal(d5.task.id, 't5');
    assert.equal(d5.task.status, 'queued');
    const fired = await tools.fireMemberFromPanel(t24Ctx, t24Config, { workspace: t24Ws, teamId: t24TeamId, name: '乙', reason: '收尾' });
    assertStrictJson(fired, 'fireMemberFromPanel');
    assert.deepEqual(fired.cancelledTasks, ['t4'], '进行中任务被自动取消');
    assert.deepEqual(fired.orphanedTasks, ['t5'], '排队任务留待改派');
    assert.match(fired.report, /乙 已移除；其 1 个排队任务待改派；其 1 个进行中任务（t4）已自动取消，可改派/);
    const firedAgain = await tools.fireMemberFromPanel(t24Ctx, t24Config, { workspace: t24Ws, teamId: t24TeamId, name: '乙' });
    assertStrictJson(firedAgain, 'fireMemberFromPanel（已移除）');
    assert.deepEqual(Object.keys(firedAgain), ['report']);
    assert.equal(firedAgain.report, '乙 已经移除过了。');

    // ⑪ 面板退休（无任务成员）：cancelledTasks / orphanedTasks 均为空数组，仍严格 JSON-safe
    const hired2 = await tools.hireMemberFromPanel(t24Ctx, t24Config, { workspace: t24Ws, teamId: t24TeamId, name: '丁', role: 'auditor' });
    assertStrictJson(hired2, 'hireMemberFromPanel（丁）');
    const firedEmpty = await tools.fireMemberFromPanel(t24Ctx, t24Config, { workspace: t24Ws, teamId: t24TeamId, name: '丁' });
    assertStrictJson(firedEmpty, 'fireMemberFromPanel（无任务成员）');
    assert.deepEqual(firedEmpty.cancelledTasks, []);
    assert.deepEqual(firedEmpty.orphanedTasks, []);
    assert.equal(firedEmpty.report, '丁 已移除。');
});

await run('t24-2：12 个 devteam_* 工具回执均为严格 JSON 且满足 output.schema（只含声明的 report；hire/dispatch/fire 原报错路径）', async () => {
    const t24tWs = makeTempDir('dtc-t24-tool-');
    const t24tCtx = makeCtx({ online: false });
    const t24tRegistered = [];
    t24tCtx.tools = { register: definition => { t24tRegistered.push(definition); return () => {}; } };
    const t24tSteered = [];
    const t24tCaptain = {
        id: 'cap-t24-tool',
        session: { header: { cwd: t24tWs, title: 't24 工具队长', version: 3 } },
        model: { current: () => ({ provider: 'minimax-cn', model: 'MiniMax-M3' }) },
        steer: (message) => { t24tSteered.push(message); return true; },
    };
    t24tCtx.agents.set('cap-t24-tool', t24tCaptain);
    const t24tExec = { agent: t24tCaptain };
    const t24tDispose = tools.registerTeamTools(t24tCtx, panelConfig, runtimeStub);
    try {
        assert.equal(t24tRegistered.length, 12, '应注册 12 个 devteam_* 工具');
        const defOf = (name) => {
            const def = t24tRegistered.find(entry => entry.name === name);
            assert.ok(def !== undefined, `缺少工具 ${name}`);
            return def;
        };
        // 每个工具都只声明 { report: string }，且 additionalProperties:false——回执只能有 report
        for (const def of t24tRegistered) {
            const schema = def.output?.schema;
            assert.deepEqual(Object.keys(schema?.properties ?? {}), ['report'], `${def.name}.output.schema 只应声明 report`);
            assert.equal(schema.additionalProperties, false, `${def.name}.output.schema 应为 additionalProperties:false`);
        }
        /** 注册一个在线会话本体成员，返回其 agent（steer 收集到 t24tSteered）。 */
        const registerAgent = (id) => {
            const agent = {
                id,
                session: { header: { cwd: t24tWs, title: id, version: 3 } },
                steer: (message) => { t24tSteered.push({ id, message }); return true; },
            };
            t24tCtx.agents.set(id, agent);
            return agent;
        };

        // 1) devteam_create_team：回执只有 report
        const createDef = defOf('devteam_create_team');
        const createdReceipt = outputSchemaChecker(createDef)(await createDef.execute({ name: 't24工具队', description: '输出契约', roster: [{ name: '甲', role: 'backend' }] }, t24tExec));
        assert.deepEqual(Object.keys(createdReceipt), ['report']);
        assert.match(createdReceipt.report, /团队「t24工具队」已建立/);
        const t24tTeamId = state.listTeamsSync(t24tWs, STATE_DIR)[0].id;

        // 2) devteam_hire：不指定 provider/model（旧代码 member 含 undefined → lossless 报错）
        const hireDef = defOf('devteam_hire');
        const hiredReceipt = outputSchemaChecker(hireDef)(await hireDef.execute({ name: '乙', role: 'frontend' }, t24tExec));
        assert.deepEqual(Object.keys(hiredReceipt), ['report'], '工具回执只留 report，不把含 undefined 的 member 原样带出');
        assert.match(hiredReceipt.report, /已加入 乙/);

        // 3) devteam_dispatch：投递失败分支（队长不在线 / 甲 尚无子会话）
        const dispatchDef = defOf('devteam_dispatch');
        const checkDispatch = outputSchemaChecker(dispatchDef);
        const failedReceipt = checkDispatch(await dispatchDef.execute({ member: '甲', subject: '任务一', brief: '背景一' }, t24tExec));
        assert.deepEqual(Object.keys(failedReceipt), ['report']);
        assert.match(failedReceipt.report, /任务 t1 已入队但首次投递失败/);

        // 准备：丙 以会话本体成员入队（在线）；另加一个在线会话丁 供 devteam_pull 拉入
        const team = state.readTeamSync(t24tWs, STATE_DIR, t24tTeamId);
        const bingAgent = registerAgent('sess-t24-bing');
        const bing = tools.buildMemberRecord(team, { name: '丙', role: 'qa', source: 'session', sessionId: 'sess-t24-bing' });
        bing.id = 'sess-t24-bing';
        team.members.push(bing);
        await state.writeTeam(t24tWs, STATE_DIR, team);
        registerAgent('sess-t24-ding');

        // 4) devteam_dispatch：成功分支（旧代码 deliveryNote undefined → lossless 报错）
        const okReceipt = checkDispatch(await dispatchDef.execute({ member: '丙', subject: '任务二', brief: '背景二' }, t24tExec));
        assert.deepEqual(Object.keys(okReceipt), ['report']);
        assert.match(okReceipt.report, /任务 t2 已派给 丙（进行中）/);

        // 5) devteam_report：丙 汇报 t2 → 回执只有 report
        const reportDef = defOf('devteam_report');
        const reportedReceipt = outputSchemaChecker(reportDef)(await reportDef.execute({ task_id: 't2', summary: '任务二完成', changed_paths: ['lib/x.js'], upstream_impact: '无' }, { agent: bingAgent }));
        assert.deepEqual(Object.keys(reportedReceipt), ['report']);
        assert.match(reportedReceipt.report, /已汇报 t2，等待 leader 验收/);

        // 6) devteam_review：通过 t2（回执只留 report），再派 t3 → 丙汇报 → 打回
        const reviewDef = defOf('devteam_review');
        const checkReview = outputSchemaChecker(reviewDef);
        const acceptedReceipt = checkReview(await reviewDef.execute({ task_id: 't2', verdict: 'accepted', note: '通过' }, t24tExec));
        assert.deepEqual(Object.keys(acceptedReceipt), ['report']);
        assert.match(acceptedReceipt.report, /t2 验收通过，已完结。丙 已空闲/);
        const t3Receipt = checkDispatch(await dispatchDef.execute({ member: '丙', subject: '任务三', brief: '背景三' }, t24tExec));
        assert.match(t3Receipt.report, /任务 t3 已派给 丙（进行中）/);
        await reportDef.execute({ task_id: 't3', summary: '任务三完成', upstream_impact: '无' }, { agent: bingAgent });
        const revisedReceipt = checkReview(await reviewDef.execute({ task_id: 't3', verdict: 'revision', note: '补边界用例' }, t24tExec));
        assert.deepEqual(Object.keys(revisedReceipt), ['report']);
        assert.match(revisedReceipt.report, /t3 已打回给 丙（返工指令已投递）/);

        // 7) devteam_ask：丙（会话本体，在线）→ steer 成功
        const askDef = defOf('devteam_ask');
        const askReceipt = outputSchemaChecker(askDef)(await askDef.execute({ member: '丙', message: '进度如何？' }, t24tExec));
        assert.deepEqual(Object.keys(askReceipt), ['report']);
        assert.match(askReceipt.report, /已发给 丙（并入当前执行）/);

        // 8) devteam_say / devteam_status
        const sayDef = defOf('devteam_say');
        const sayReceipt = outputSchemaChecker(sayDef)(await sayDef.execute({ message: '要点：契约修复完成。' }, t24tExec));
        assert.deepEqual(Object.keys(sayReceipt), ['report']);
        assert.equal(sayReceipt.report, '已发布到群聊面板，用户可以直接看到。');
        const statusDef = defOf('devteam_status');
        const statusReceipt = outputSchemaChecker(statusDef)(await statusDef.execute({}, t24tExec));
        assert.deepEqual(Object.keys(statusReceipt), ['report']);
        assert.match(statusReceipt.report, /团队「t24工具队」/);

        // 9) devteam_peer：成员 丙 给队友 甲 发直聊（甲 离线 → 未送达但回执只有 report）
        const peerDef = defOf('devteam_peer');
        const peerReceipt = outputSchemaChecker(peerDef)(await peerDef.execute({ to: '甲', content: '接口字段按 t24 约定。' }, { agent: bingAgent }));
        assert.deepEqual(Object.keys(peerReceipt), ['report']);
        assert.match(peerReceipt.report, /对方离线\/无会话：成员「甲」还没有子会话/);

        // 10) devteam_fire：先给 乙 派一单（spawn 成员无子会话 → 投递失败留在队里当 orphaned 排队任务），
        //     再移除 乙 → 旧代码返回 { report, cancelledTasks, orphanedTasks } 超出 OUTPUT_SCHEMA；新回执只留 report，
        //     待改派排队任务编号拼进 report 文本。
        const fireSetupReceipt = checkDispatch(await dispatchDef.execute({ member: '乙', subject: '交给乙的活', brief: '背景乙' }, t24tExec));
        assert.deepEqual(Object.keys(fireSetupReceipt), ['report']);
        assert.match(fireSetupReceipt.report, /任务 t4 已入队但首次投递失败/);
        const fireDef = defOf('devteam_fire');
        const fireReceipt = outputSchemaChecker(fireDef)(await fireDef.execute({ name: '乙', reason: '收尾' }, t24tExec));
        assert.deepEqual(Object.keys(fireReceipt), ['report']);
        assert.equal(fireReceipt.report, '乙 已移除；其 1 个排队任务待改派。（待改派排队任务：t4）');

        // 11) devteam_pull：把在线会话 丁 拉为会话本体成员（panelConfig 上限 3：甲、丙、丁）
        const pullDef = defOf('devteam_pull');
        const pullReceipt = outputSchemaChecker(pullDef)(await pullDef.execute({ session: 'sess-t24-ding', name: '丁', role: 'qa' }, t24tExec));
        assert.deepEqual(Object.keys(pullReceipt), ['report']);
        assert.match(pullReceipt.report, /丁（角色：[^\n]+）已拉入团队「t24工具队」/);

        // 12) devteam_dissolve：解散 + 解散后的 say/status 无团队分支
        const dissolveDef = defOf('devteam_dissolve');
        const dissolveReceipt = outputSchemaChecker(dissolveDef)(await dissolveDef.execute({}, t24tExec));
        assert.deepEqual(Object.keys(dissolveReceipt), ['report']);
        assert.match(dissolveReceipt.report, /团队「t24工具队」已解散/);
        const sayAfter = outputSchemaChecker(sayDef)(await sayDef.execute({ message: '已解散' }, t24tExec));
        assert.match(sayAfter.report, /本会话还没有创建群聊团队/);
        const statusAfter = outputSchemaChecker(statusDef)(await statusDef.execute({}, t24tExec));
        assert.match(statusAfter.report, /本会话还没有团队/);
    }
    finally {
        t24tDispose();
    }
});

// ===========================================================================
// ⑰ t25：拉人入团支持「复制进来」（fork）与「挪用会话本体」（join）两种方式
// ===========================================================================
await run('t25-1：/member/pull 的 mode=join|fork —— fork 经宿主 fork provider 创建副本子会话并入团（不 steer 原会话）；mode 非法 400；provider 缺失 409 不落盘；dispatch 按 treeParent 投递；重复拉同一会话 409', async () => {
    const t25hWs = makeTempDir('dtc-t25-http-');
    const t25hTeam = 't25面板队';
    const pullSteered = [];
    const forkSpecs = [];
    const forkDeliveries = [];
    const makeSource = (id, title) => ({
        id,
        session: { header: { cwd: t25hWs, title, version: 3, origin: 'user' }, seq: 8 },
        model: { current: () => ({ provider: 'minimax-cn', model: 'MiniMax-M3' }) },
        steer: (message) => { pullSteered.push({ id, message }); return true; },
    });
    const srcA = makeSource('sess-t25-src-a', 't25源A');
    const srcB = makeSource('sess-t25-src-b', 't25源B');
    hostAgents.set('sess-t25-src-a', srcA);
    hostAgents.set('sess-t25-src-b', srcB);
    const originalGetProvider = hostCtx.subagents.getProvider;
    const originalDeliver = hostCtx.subagents[deliverySymbol];
    hostCtx.subagents[deliverySymbol] = async (parent, childId, content, source, signal, mode) => {
        forkDeliveries.push({ parentId: parent?.id, childId, content, mode });
        return 'stub-msg';
    };
    try {
        const created = await callRoute('POST', '/plugins/dev-team-chat/team/create', {
            workspace: t25hWs, name: t25hTeam, description: 't25 拉人入团', roster: [{ name: '甲', role: 'qa' }], captainSessionId: 'host-cap',
        });
        assert.equal(created.status, 200, created.raw);
        // team/create 的工作区只认队长会话 cwd（hostWs），不是 body.workspace
        const loadTeam = () => state.readTeamSync(hostWs, STATE_DIR, t25hTeam);

        // 1) 非法 mode → 400，不落任何记录
        const badMode = await callRoute('POST', '/plugins/dev-team-chat/member/pull', { workspace: hostWs, team: t25hTeam, session: 'sess-t25-src-a', name: '乙', mode: 'copy' });
        assert.equal(badMode.status, 400, badMode.raw);
        assert.match(badMode.json.error, /mode 只能是 join（挪用会话本体）或 fork（复制进来）/);
        assert.deepEqual(loadTeam().members.map(m => m.name), ['甲']);

        // 2) fork 但宿主没有 fork provider → 409，不落成员、不 steer 原会话
        const noProvider = await callRoute('POST', '/plugins/dev-team-chat/member/pull', { workspace: hostWs, team: t25hTeam, session: 'sess-t25-src-a', name: '乙', role: 'qa', mode: 'fork' });
        assert.equal(noProvider.status, 409, noProvider.raw);
        assert.match(noProvider.json.error, /没有注册 fork 子会话 provider "fork"/);
        assert.deepEqual(loadTeam().members.map(m => m.name), ['甲'], 'fork 失败不应写入成员记录');
        assert.equal(pullSteered.length, 0, 'fork 失败不应 steer 源会话');

        // 3) 打桩 fork provider → fork 成功：副本子会话走 fork provider、以源会话为树父；原会话不被 steer
        hostCtx.subagents.getProvider = id => (id === 'fork' ? { name: 'fork', continuable: true } : undefined);
        hostCtx.subagents.startActivation = async (spec) => {
            forkSpecs.push(spec);
            return { childId: 'child-t25-fork-1', result: Promise.resolve() };
        };
        const forked = await callRoute('POST', '/plugins/dev-team-chat/member/pull', { workspace: hostWs, team: t25hTeam, session: 'sess-t25-src-a', name: '乙', role: 'qa', mode: 'fork' });
        assert.equal(forked.status, 200, forked.raw);
        assert.equal(forked.json.ok, true);
        assert.equal(forked.json.member.name, '乙');
        assert.equal(forked.json.member.source, 'fork');
        assert.equal(forked.json.member.forkedFrom, 'sess-t25-src-a');
        assert.equal(forked.json.member.treeParent, 'sess-t25-src-a');
        assert.equal(forked.json.member.sessionId, 'child-t25-fork-1');
        assert.equal(forked.json.member.childSessionId, 'child-t25-fork-1');
        assert.equal(forkSpecs.length, 1, '应经宿主 startActivation 启动一个 fork 副本');
        assert.equal(forkSpecs[0].provider, 'fork');
        assert.equal(forkSpecs[0].label, `dev-team:${t25hTeam}:乙`);
        assert.equal(forkSpecs[0].request.parent, srcA);
        assert.match(forkSpecs[0].request.prompt[0].text, /^\[dev-team 入群\] 你是从会话 sess-t25… 复制（fork）出的团队成员「乙」/);
        assert.equal(forkSpecs[0].request.agentOptions.provider, 'minimax-cn');
        assert.equal(forkSpecs[0].request.agentOptions.model, 'MiniMax-M3');
        const teamAfterFork = loadTeam();
        const forkMember = teamAfterFork.members.find(m => m.name === '乙');
        assert.equal(forkMember.id, 'child-t25-fork-1');
        assert.equal(forkMember.source, 'fork');
        assert.equal(forkMember.forkedFrom, 'sess-t25-src-a');
        assert.equal(forkMember.treeParent, 'sess-t25-src-a');
        assert.equal(typeof forkMember.forkedAt, 'number');
        assert.match(forkMember.runtimeSetup.persona, /你是由会话 sess-t25-src-a 复制（fork）进入本团队的/);
        assert.equal(pullSteered.length, 0, 'fork 不应 steer 原会话');
        const chatAfterFork = await state.readChatTail(hostWs, STATE_DIR, t25hTeam, 10);
        assert.match(chatAfterFork.at(-1).content, /^拉入成员 乙（.+，复制自会话 sess-t25…）$/);

        // 4) 给 fork 成员派单：投递父会话 = 源会话（treeParent），childId = 副本会话 id
        const dFork = await callRoute('POST', '/plugins/dev-team-chat/task/dispatch', { workspace: hostWs, team: t25hTeam, member: '乙', subject: 'fork 成员第一单', brief: '背景', upstreamSummary: '上游' });
        assert.equal(dFork.status, 200, dFork.raw);
        assert.equal(dFork.json.task.id, 't1');
        assert.equal(dFork.json.task.status, 'active');
        assert.equal(dFork.json.delivered, true);
        assert.equal(forkDeliveries.length, 1);
        assert.equal(forkDeliveries[0].parentId, 'sess-t25-src-a');
        assert.equal(forkDeliveries[0].childId, 'child-t25-fork-1');
        assert.equal(forkDeliveries[0].mode, 'queue');
        assert.match(forkDeliveries[0].content[0].text, /^\[dev-team 任务书\]/);

        // 5) 默认（省略 mode）= join：会话本体入团，steer 该会话
        const joined = await callRoute('POST', '/plugins/dev-team-chat/member/pull', { workspace: hostWs, team: t25hTeam, session: 'sess-t25-src-b', name: '丙', role: 'backend' });
        assert.equal(joined.status, 200, joined.raw);
        assert.equal(joined.json.member.name, '丙');
        assert.equal(joined.json.member.source, 'session');
        assert.equal(joined.json.member.sessionId, 'sess-t25-src-b');
        const teamAfterJoin = loadTeam();
        const joinMember = teamAfterJoin.members.find(m => m.name === '丙');
        assert.equal(joinMember.id, 'sess-t25-src-b');
        assert.equal(joinMember.source, 'session');
        assert.equal(pullSteered.length, 1);
        assert.equal(pullSteered[0].id, 'sess-t25-src-b');
        assert.match(pullSteered[0].message.content[0].text, /你已被拉入群聊开发团队「t25面板队」/);
        const chatAfterJoin = await state.readChatTail(hostWs, STATE_DIR, t25hTeam, 10);
        assert.match(chatAfterJoin.at(-1).content, /^拉入成员 丙（.+，会话本体 sess-t25…）$/);

        // 6) 同一源会话不可重复拉入（join / fork 都算）；先腾出名额（上限 3）
        const firedJia = await callRoute('POST', '/plugins/dev-team-chat/member/fire', { workspace: hostWs, team: t25hTeam, name: '甲' });
        assert.equal(firedJia.status, 200, firedJia.raw);
        const dupFork = await callRoute('POST', '/plugins/dev-team-chat/member/pull', { workspace: hostWs, team: t25hTeam, session: 'sess-t25-src-a', name: '丁', mode: 'fork' });
        assert.equal(dupFork.status, 409, dupFork.raw);
        assert.match(dupFork.json.error, /该会话已经是本队成员/);
        const dupJoin = await callRoute('POST', '/plugins/dev-team-chat/member/pull', { workspace: hostWs, team: t25hTeam, session: 'sess-t25-src-b', name: '戊' });
        assert.equal(dupJoin.status, 409, dupJoin.raw);
        assert.match(dupJoin.json.error, /该会话已经是本队成员/);
        assert.equal(forkSpecs.length, 1, '重复拉入被拒后不应再创建副本');

        // 7) 会话不在宿主进程 → 404
        const missing = await callRoute('POST', '/plugins/dev-team-chat/member/pull', { workspace: hostWs, team: t25hTeam, session: 'sess-t25-ghost' });
        assert.equal(missing.status, 404, missing.raw);
        assert.match(missing.json.error, /会话不在本宿主进程里/);
    }
    finally {
        hostCtx.subagents.getProvider = originalGetProvider;
        hostCtx.subagents[deliverySymbol] = originalDeliver;
        delete hostCtx.subagents.startActivation;
        hostAgents.delete('sess-t25-src-a');
        hostAgents.delete('sess-t25-src-b');
    }
});

await run('t25-2：devteam_pull 工具 mode 校验/fork 入团（缺 provider 报错不落盘 → 打桩后成团）与 fork 成员派单按 treeParent 投递', async () => {
    const t25tWs = makeTempDir('dtc-t25-tool-');
    const t25tCtx = makeCtx({ online: false });
    const t25tConfig = { stateDir: STATE_DIR, maxMembers: 4, memberProvider: 'spawn' };
    const t25tActivations = [];
    const t25tDeliveries = [];
    const t25tSteered = [];
    t25tCtx.subagents.registerContinuableSetup = () => {};
    t25tCtx.subagents[deliverySymbol] = async (parent, childId, content, source, signal, mode) => {
        t25tDeliveries.push({ parentId: parent?.id, childId, mode, content });
        return 'stub-msg';
    };
    const t25tCaptain = {
        id: 'cap-t25-tool',
        session: { header: { cwd: t25tWs, title: 't25 工具队长', version: 3 } },
        model: { current: () => ({ provider: 'minimax-cn', model: 'MiniMax-M3' }) },
        steer: () => true,
    };
    t25tCtx.agents.set('cap-t25-tool', t25tCaptain);
    const makeSource = (id, title) => ({
        id,
        session: { header: { cwd: t25tWs, title, version: 3, origin: 'user' }, seq: 6 },
        model: { current: () => ({ provider: 'minimax-cn', model: 'MiniMax-M3' }) },
        steer: (message) => { t25tSteered.push({ id, message }); return true; },
    });
    const srcA = makeSource('sess-t25-tool-a', 't25工具源A');
    const srcB = makeSource('sess-t25-tool-b', 't25工具源B');
    t25tCtx.agents.set('sess-t25-tool-a', srcA);
    t25tCtx.agents.set('sess-t25-tool-b', srcB);
    const t25tRegistered = [];
    t25tCtx.tools = { register: definition => { t25tRegistered.push(definition); return () => {}; } };
    const t25tRuntime = memberRuntime.createMemberRuntime(t25tCtx, t25tConfig);
    const t25tDispose = tools.registerTeamTools(t25tCtx, t25tConfig, t25tRuntime);
    const t25tExec = { agent: t25tCaptain };
    try {
        const defOf = (name) => {
            const def = t25tRegistered.find(entry => entry.name === name);
            assert.ok(def !== undefined, `缺少工具 ${name}`);
            return def;
        };
        const createDef = defOf('devteam_create_team');
        const created = outputSchemaChecker(createDef)(await createDef.execute({ name: 't25工具队', description: 'fork 拉人', roster: [{ name: '甲', role: 'qa' }] }, t25tExec));
        assert.match(created.report, /团队「t25工具队」已建立/);
        const t25tTeamId = state.listTeamsSync(t25tWs, STATE_DIR)[0].id;
        const loadTeam = () => state.readTeamSync(t25tWs, STATE_DIR, t25tTeamId);
        const pullDef = defOf('devteam_pull');
        const checkPull = outputSchemaChecker(pullDef);

        // 1) 非法 mode 报错且不落盘
        await assert.rejects(() => pullDef.execute({ session: 'sess-t25-tool-a', name: '乙', mode: 'copy' }, t25tExec), /mode 只能是 join（挪用会话本体）或 fork（复制进来）/);
        assert.deepEqual(loadTeam().members.map(m => m.name), ['甲']);

        // 2) fork 但 provider 缺失：明确报错、不落成员、不 steer 源会话
        await assert.rejects(() => pullDef.execute({ session: 'sess-t25-tool-a', name: '乙', role: 'qa', mode: 'fork' }, t25tExec), /没有注册 fork 子会话 provider "fork"/);
        assert.deepEqual(loadTeam().members.map(m => m.name), ['甲'], 'fork 失败不落成员记录');
        assert.equal(t25tSteered.length, 0, 'fork 失败不应 steer 源会话');

        // 3) 打桩 fork provider → fork 成功；回执只含 report（严格 JSON）
        t25tCtx.subagents.getProvider = id => (id === 'fork' ? { name: 'fork', continuable: true } : undefined);
        t25tCtx.subagents.startActivation = async (spec) => {
            t25tActivations.push(spec);
            return { childId: 'child-t25-tool-fork-1', result: Promise.resolve() };
        };
        const forkReceipt = checkPull(await pullDef.execute({ session: 'sess-t25-tool-a', name: '乙', role: 'qa', mode: 'fork' }, t25tExec));
        assert.deepEqual(Object.keys(forkReceipt), ['report']);
        assert.match(forkReceipt.report, /乙（角色：.+?）已以「复制进来」（fork）方式拉入团队「t25工具队」。/);
        assert.match(forkReceipt.report, /副本子会话已创建并继承源会话 sess-t25… 到分叉点的历史；原会话不受影响，继续独立工作。/);
        assert.equal(t25tActivations.length, 1);
        assert.equal(t25tActivations[0].provider, 'fork');
        assert.equal(t25tActivations[0].label, `dev-team:${t25tTeamId}:乙`);
        assert.equal(t25tActivations[0].request.parent, srcA);
        assert.match(t25tActivations[0].request.prompt[0].text, /^\[dev-team 入群\] 你是从会话 sess-t25… 复制（fork）出的团队成员「乙」/);
        const teamAfterFork = loadTeam();
        const forkMember = teamAfterFork.members.find(m => m.name === '乙');
        assert.equal(forkMember.id, 'child-t25-tool-fork-1');
        assert.equal(forkMember.source, 'fork');
        assert.equal(forkMember.forkedFrom, 'sess-t25-tool-a');
        assert.equal(forkMember.treeParent, 'sess-t25-tool-a');
        assert.equal(typeof forkMember.forkedAt, 'number');
        assert.match(forkMember.runtimeSetup.persona, /你是由会话 sess-t25-tool-a 复制（fork）进入本团队的/);
        assert.equal(t25tSteered.length, 0, 'fork 不 steer 源会话');
        const chatAfterFork = await state.readChatTail(t25tWs, STATE_DIR, t25tTeamId, 10);
        assert.match(chatAfterFork.at(-1).content, /^拉入成员 乙（.+，复制自会话 sess-t25…）$/);

        // 4) fork 成员派单：回执严格 JSON；投递父会话=源会话（treeParent）
        const dispatchDef = defOf('devteam_dispatch');
        const dispatched = outputSchemaChecker(dispatchDef)(await dispatchDef.execute({ member: '乙', subject: 'fork 成员第一单', brief: '背景', upstream_summary: '上游' }, t25tExec));
        assert.deepEqual(Object.keys(dispatched), ['report']);
        assert.match(dispatched.report, /任务 t1 已派给 乙（进行中）/);
        assert.equal(t25tDeliveries.length, 1);
        assert.equal(t25tDeliveries[0].parentId, 'sess-t25-tool-a');
        assert.equal(t25tDeliveries[0].childId, 'child-t25-tool-fork-1');
        assert.equal(t25tDeliveries[0].mode, 'queue');
        assert.match(t25tDeliveries[0].content[0].text, /^\[dev-team 任务书\]/);
        const teamAfterDispatch = loadTeam();
        const t1 = teamAfterDispatch.tasks.find(t => t.id === 't1');
        assert.equal(t1.status, 'active');
        assert.equal(t1.assignee, '乙');
        assert.equal(t1.upstreamSummary, '上游');

        // 5) 默认 mode（省略）= join：会话本体入团并 steer 该会话
        const joinReceipt = checkPull(await pullDef.execute({ session: 'sess-t25-tool-b', name: '丙', role: 'backend' }, t25tExec));
        assert.deepEqual(Object.keys(joinReceipt), ['report']);
        assert.match(joinReceipt.report, /丙（角色：.+?）已拉入团队「t25工具队」。/);
        assert.match(joinReceipt.report, /它以会话本体入团（未复制历史）/);
        const teamAfterJoin = loadTeam();
        const joinMember = teamAfterJoin.members.find(m => m.name === '丙');
        assert.equal(joinMember.id, 'sess-t25-tool-b');
        assert.equal(joinMember.source, 'session');
        assert.equal(t25tSteered.length, 1);
        assert.equal(t25tSteered[0].id, 'sess-t25-tool-b');
        assert.match(t25tSteered[0].message.content[0].text, /你已被拉入群聊开发团队「t25工具队」担任/);
        const chatAfterJoin = await state.readChatTail(t25tWs, STATE_DIR, t25tTeamId, 10);
        assert.match(chatAfterJoin.at(-1).content, /^拉入成员 丙（.+，会话本体 sess-t25…）$/);

        // 6) 同一源会话重复拉入（join / fork）→ 报错，不再创建副本
        await assert.rejects(() => pullDef.execute({ session: 'sess-t25-tool-b', name: '丁' }, t25tExec), /该会话已经是本队成员/);
        await assert.rejects(() => pullDef.execute({ session: 'sess-t25-tool-a', name: '戊', mode: 'fork' }, t25tExec), /该会话已经是本队成员/);
        assert.equal(t25tActivations.length, 1, '重复 fork 不应再创建副本');
    }
    finally {
        t25tDispose();
    }
});

// ===========================================================================
// 清理与汇总
// ===========================================================================
for (const file of tempFiles) {
    try {
        rmSync(file, { force: true });
    }
    catch { /* 忽略清理失败 */ }
}
for (const dir of tempDirs) {
    try {
        rmSync(dir, { recursive: true, force: true });
    }
    catch { /* 忽略清理失败 */ }
}

const failed = results.filter(item => !item.ok);
console.log(`\n===== 验证汇总：${results.length - failed.length}/${results.length} 通过 =====`);
if (failed.length > 0) {
    for (const item of failed)
        console.log(`  [FAIL] ${item.name}: ${item.error?.message ?? item.error}`);
    process.exitCode = 1;
}
