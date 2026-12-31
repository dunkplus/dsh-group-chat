#!/usr/bin/env node
/**
 * dev-team-chat v1.0 发布前 HTTP 冒烟脚本（无鉴权、只读探针）。
 *
 * 职责：在「统一重载 + 重启 DSH」之后，对运行中的宿主实际发 HTTP 请求，核对：
 *   1. 18 条 /plugins/dev-team-chat/* 已注册路由（6 条 GET/HEAD + 12 条 POST）在无鉴权
 *      （不带 Cookie / Authorization）下均被拒绝：期望 401；若宿主行为是 403，按实测记录
 *      并计入 PASS（任务书允许）；
 *   2. 未注册路径（未知子路径、前缀根、精确路由尾部多一段、前缀外同形路径）返回 404；
 *   3. 每条路由的非法方法（GET 路由发 POST、POST 路由发 GET）在无鉴权下的实际响应，
 *      期望 401 或 405，逐条记录实测状态码（不预设一定是哪一个：宿主可能先鉴权、
 *      也可能先做方法校验；若到达插件 handler，lib/web-routes.js 先鉴权后校验方法）；
 *   4. 输出 PASS/FAIL 逐条结果与汇总，退出码：0 全过 / 1 有断言失败 / 2 无法连接宿主或用法错误；
 *   5. 宿主未开 / 地址端口不对 / 超时：给出友好提示（重启后端口会变，以实际地址为准）。
 *
 * 用法：
 *   node scripts/verify-http.mjs [baseUrl] [--with-backend] [--timeout=<ms>]
 *   node scripts/verify-http.mjs --self-test
 *   - baseUrl 默认 http://127.0.0.1:53954；可写成 127.0.0.1:53954（自动补 http://）。
 *   - --with-backend 先跑 scripts/verify-backend.mjs（第一层门，期望全过；2026-12-30 t15 实测 75/75）。
 *   - --timeout=<ms> 单个请求超时，默认 8000ms。
 *   - --self-test 无副作用自检：脚本在 127.0.0.1 临时端口起内建 mock，依次验证
 *     「healthy 全过退出 0」「leaky 有失败退出 1」「silent 超时退出 2」三种场景，
 *     不访问真实宿主、不读写插件状态。
 *
 * 约束：
 *   - 纯 Node（>=22，使用内置 fetch），零第三方依赖；
 *   - 不重载插件、不登录、不携带任何会话凭据、不发送真实写请求：
 *     所有 POST 探针只带空 JSON 对象 {}，且预期在鉴权层就被拒绝，不会触达业务 handler；
 *   - 路由清单以 lib/index.js 的 registerRoute 为准（18 条；t14 新增 POST /team/delete）。
 *
 * 注意：本脚本只覆盖「无鉴权外部可见」的冒烟层。F-1~F-16 中需要登录态才能观察的
 * 行为（工作区白名单、敏感文件拦截、已解散 409、方法校验 405 等）见
 * docs/测试计划-20261230.md 的 L3 安全回归清单，由 verify-backend.mjs（当前 75/75）与
 * 页面同源请求共同验证。
 */
import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_BASE_URL = 'http://127.0.0.1:53954';
const DEFAULT_TIMEOUT_MS = 8000;
const PREFIX = '/plugins/dev-team-chat';
const SELF_PATH = fileURLToPath(import.meta.url);

/**
 * lib/index.js 中 registerRoute 注册的全部 18 条路由（按源码出现顺序，t14 后）。
 * line 为 lib/index.js 当前工作副本的行号范围，供发布前与源码逐条核对。
 */
const ROUTES = [
    { method: 'GET', path: '/state', line: 'lib/index.js:269-294' },
    { method: 'GET', path: '/chat', line: 'lib/index.js:295-309' },
    { method: 'GET', path: '/roles', line: 'lib/index.js:310-318' },
    { method: 'GET', path: '/sessions', line: 'lib/index.js:320-348' },
    { method: 'POST', path: '/member/pull', line: 'lib/index.js:350-425' },
    { method: 'POST', path: '/send', line: 'lib/index.js:427-452' },
    { method: 'POST', path: '/member/model', line: 'lib/index.js:454-494' },
    { method: 'POST', path: '/task/review', line: 'lib/index.js:496-510' },
    { method: 'POST', path: '/task/dispatch', line: 'lib/index.js:512-528' },
    { method: 'POST', path: '/task/cancel', line: 'lib/index.js:530-543' },
    { method: 'POST', path: '/member/hire', line: 'lib/index.js:545-561' },
    { method: 'POST', path: '/member/fire', line: 'lib/index.js:563-576' },
    { method: 'POST', path: '/member/ask', line: 'lib/index.js:578-591' },
    { method: 'POST', path: '/team/create', line: 'lib/index.js:593-608' },
    { method: 'POST', path: '/team/model', line: 'lib/index.js:610-624' },
    { method: 'POST', path: '/team/delete', line: 'lib/index.js:626-640' },
    { method: 'GET', path: '/file-preview', line: 'lib/index.js:642-661' },
    { method: 'GET', path: '/export', line: 'lib/index.js:663-679' },
];

/** 未注册路径（前缀根、未知子路径、精确匹配路由尾部多一段、前缀外同形路径）。 */
const UNKNOWN_PATHS = [
    { label: '未知子路径', urlPath: `${PREFIX}/__not_registered__` },
    { label: '前缀根（无路由）', urlPath: PREFIX },
    { label: '精确路由尾部多余一段', urlPath: `${PREFIX}/state/extra` },
    { label: '非本插件前缀', urlPath: '/plugins/__not_registered__/state' },
];

const color = process.stdout.isTTY && process.env.NO_COLOR === undefined;
const paint = (code, text) => (color ? `\u001b[${code}m${text}\u001b[0m` : text);
const green = (text) => paint('32', text);
const red = (text) => paint('31', text);
const dim = (text) => paint('2', text);
const bold = (text) => paint('1', text);

function printHelp() {
    console.log([
        'dev-team-chat HTTP 冒烟脚本（无鉴权）',
        '',
        '用法:',
        '  node scripts/verify-http.mjs [baseUrl] [--with-backend] [--timeout=<ms>]',
        '  node scripts/verify-http.mjs --self-test',
        '',
        '  baseUrl          宿主 GUI 地址，默认 http://127.0.0.1:53954',
        '                   （重启后端口可能变化，以实际地址为准）',
        '  --with-backend   先运行 scripts/verify-backend.mjs（第一层门，期望全过；当前 75/75）',
        '  --timeout=<ms>   单个 HTTP 请求超时，默认 8000',
        '  --self-test      无副作用自检：内建 mock 验证 全过退出 0 / 有失败退出 1 / 超时退出 2',
        '  -h, --help       显示本帮助',
        '',
        '退出码: 0 全部通过；1 有失败项；2 无法连接宿主或参数错误',
    ].join('\n'));
}

function parseArgs(argv) {
    const opts = { baseUrl: DEFAULT_BASE_URL, timeoutMs: DEFAULT_TIMEOUT_MS, withBackend: false, selfTest: false, help: false };
    const positional = [];
    for (const arg of argv) {
        if (arg === '-h' || arg === '--help') {
            opts.help = true;
        }
        else if (arg === '--with-backend') {
            opts.withBackend = true;
        }
        else if (arg === '--self-test') {
            opts.selfTest = true;
        }
        else if (arg.startsWith('--timeout=')) {
            const value = Number(arg.slice('--timeout='.length));
            if (!Number.isFinite(value) || value <= 0)
                throw new Error(`--timeout 需要正数毫秒，收到：${arg}`);
            opts.timeoutMs = Math.trunc(value);
        }
        else if (arg.startsWith('-')) {
            throw new Error(`未知参数：${arg}`);
        }
        else {
            positional.push(arg);
        }
    }
    if (positional.length > 1)
        throw new Error(`只接受一个 baseUrl，收到多个：${positional.join(' ')}`);
    if (positional.length === 1)
        opts.baseUrl = positional[0];
    return opts;
}

/** 规范化 baseUrl：缺协议补 http://，去尾斜杠，仅允许 http/https。 */
function normalizeBaseUrl(raw) {
    const text = String(raw ?? '').trim();
    if (text === '')
        throw new Error('baseUrl 不能为空');
    const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `http://${text}`;
    let parsed;
    try {
        parsed = new URL(withScheme);
    }
    catch {
        throw new Error(`baseUrl 不是合法 URL：${raw}`);
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')
        throw new Error(`baseUrl 只支持 http/https：${raw}`);
    parsed.search = '';
    parsed.hash = '';
    return parsed.toString().replace(/\/+$/, '');
}

/** 把 fetch 抛出的网络异常翻译成一句人话。 */
function describeNetworkError(error, timeoutMs) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError')
        return `请求超时（${timeoutMs}ms 内无响应）`;
    const code = error?.cause?.code ?? error?.code ?? '';
    const known = {
        ECONNREFUSED: '连接被拒绝（ECONNREFUSED）',
        ECONNRESET: '连接被重置（ECONNRESET）',
        ENOTFOUND: '主机名无法解析（ENOTFOUND）',
        EHOSTUNREACH: '主机不可达（EHOSTUNREACH）',
        ETIMEDOUT: '连接超时（ETIMEDOUT）',
        UND_ERR_CONNECT_TIMEOUT: '连接超时（UND_ERR_CONNECT_TIMEOUT）',
        UND_ERR_SOCKET: '连接被关闭（UND_ERR_SOCKET）',
    };
    if (code !== '')
        return known[code] ?? `${code}：${error?.cause?.message ?? error?.message ?? ''}`;
    return error?.cause?.message ?? error?.message ?? String(error);
}

/**
 * 发一个无鉴权请求。不带 Cookie/Authorization，不跟随重定向（避免 3xx 掩盖真实状态）。
 * 返回 { ok:true, status, statusText, allow, contentType, body } 或 { ok:false, error, reason }。
 */
async function probe(baseUrl, method, urlPath, timeoutMs) {
    const url = `${baseUrl}${urlPath}`;
    const headers = method === 'POST'
        ? { 'content-type': 'application/json', accept: 'application/json' }
        : { accept: 'application/json' };
    try {
        const response = await fetch(url, {
            method,
            headers,
            body: method === 'POST' ? '{}' : undefined,
            credentials: 'omit',
            redirect: 'manual',
            cache: 'no-store',
            signal: AbortSignal.timeout(timeoutMs),
        });
        let body = '';
        try {
            body = await response.text();
        }
        catch {
            // 响应体读取失败不影响状态码判定。
        }
        return {
            ok: true,
            status: response.status,
            statusText: response.statusText,
            allow: response.headers.get('allow') ?? '',
            contentType: response.headers.get('content-type') ?? '',
            body,
        };
    }
    catch (error) {
        return { ok: false, error, reason: describeNetworkError(error, timeoutMs) };
    }
}

const failures = [];
let passed = 0;
let total = 0;

function record(ok, line, detailLines = []) {
    total += 1;
    if (ok) {
        passed += 1;
        console.log(`  ${green('PASS')}  ${line}`);
    }
    else {
        failures.push(`${line}${detailLines.length > 0 ? ` | ${detailLines.join(' ')}` : ''}`);
        console.log(`  ${red('FAIL')}  ${line}`);
        for (const detail of detailLines)
            console.log(`        ${detail}`);
    }
}

function snippet(result, max = 120) {
    const body = String(result.body ?? '').replace(/\s+/g, ' ').trim();
    return body.length > max ? `${body.slice(0, max)}…` : body;
}

function describeResult(result) {
    return `${result.status}${result.statusText ? ` ${result.statusText}` : ''}`;
}

async function runProbeSuite(opts) {
    console.log(bold('dev-team-chat v1.0 发布前 HTTP 冒烟（无鉴权 / 只读探针）'));
    console.log(`Node ${process.version} · 目标宿主 ${opts.baseUrl}`);
    console.log(dim('不带 Cookie/Authorization；POST 探针仅发送空 JSON {}，预期在鉴权层被拒绝，不触达业务 handler。'));
    console.log(dim(`路由清单：lib/index.js ${ROUTES.length} 条（GET ${ROUTES.filter(r => r.method === 'GET').length} + POST ${ROUTES.filter(r => r.method === 'POST').length}；t14 后含 /team/delete）`));

    // ---- 可选第一层门：verify-backend.mjs ----
    if (opts.withBackend) {
        const backendPath = path.join(path.dirname(SELF_PATH), 'verify-backend.mjs');
        console.log(`\n${bold('[0/3] 第一层门：scripts/verify-backend.mjs（期望全过；当前 75/75，脚本只转述其退出码）')}`);
        const run = spawnSync(process.execPath, [backendPath], { stdio: 'inherit' });
        const ok = run.status === 0;
        const reason = run.error !== undefined ? String(run.error.message ?? run.error) : `exit=${run.status}${run.signal ? ` signal=${run.signal}` : ''}`;
        record(ok, `verify-backend.mjs → ${ok ? '通过（退出码 0）' : `未通过（${reason}）`}`);
    }

    // ---- 连接性预检：宿主没开时给出明确提示，而不是逐条报错 ----
    const preflight = await probe(opts.baseUrl, 'GET', `${PREFIX}/roles`, opts.timeoutMs);
    if (!preflight.ok) {
        console.error(`\n${red('✗ 无法连接宿主')} ${opts.baseUrl}：${preflight.reason}`);
        console.error('  请确认：');
        console.error('    1) DSH 宿主已启动，且传入的地址/端口是重启后当前 GUI 的实际地址（端口随重启变化）；');
        console.error('    2) 地址可写成 http://127.0.0.1:<端口>，例如：node scripts/verify-http.mjs http://127.0.0.1:53954');
        console.error('    3) 本机 node 版本 >= 22（本机 PATH 无 node 时，用 DSH 运行时 node 绝对路径执行本脚本）。');
        return 2;
    }

    // ---- [1/3] 18 条已注册路由：无鉴权 → 401（403 按实测注明） ----
    console.log(`\n${bold(`[1/3] 已注册路由（${ROUTES.length} 条）· 无鉴权 · 期望 401（若实测 403 则按实测注明并计入通过）`)}`);
    for (const route of ROUTES) {
        const urlPath = `${PREFIX}${route.path}`;
        const result = await probe(opts.baseUrl, route.method, urlPath, opts.timeoutMs);
        const line = `${route.method.padEnd(4)} ${urlPath}`;
        if (!result.ok) {
            record(false, `${line} → 请求失败：${result.reason}`, [dim(route.line)]);
            continue;
        }
        if (result.status === 401) {
            record(true, `${line} → ${describeResult(result)}`);
        }
        else if (result.status === 403) {
            record(true, `${line} → ${describeResult(result)} ${dim('（实测 403：按任务书按实测注明）')}`);
        }
        else {
            record(false, `${line} → ${describeResult(result)}（期望 401；403 也可接受并按实测注明）`, [
                `body: ${snippet(result) || '(空)'} | ${route.line}`,
            ]);
        }
    }

    // ---- [2/3] 未注册路径：期望 404 ----
    console.log(`\n${bold(`[2/3] 未注册路径（${UNKNOWN_PATHS.length} 条）· 无鉴权 · 期望 404`)}`);
    for (const item of UNKNOWN_PATHS) {
        const result = await probe(opts.baseUrl, 'GET', item.urlPath, opts.timeoutMs);
        const line = `GET  ${item.urlPath} ${dim(`（${item.label}）`)}`;
        if (!result.ok) {
            record(false, `${line} → 请求失败：${result.reason}`);
            continue;
        }
        if (result.status === 404) {
            record(true, `${line} → ${describeResult(result)}`);
        }
        else {
            record(false, `${line} → ${describeResult(result)}（期望 404）`, [`body: ${snippet(result) || '(空)'}`]);
        }
    }

    // ---- [3/3] 非法方法：期望 401 或 405，逐条记录实测值 ----
    console.log(`\n${bold(`[3/3] 非法方法（每条路由 1 次，共 ${ROUTES.length} 次）· 无鉴权 · 期望 401 或 405（逐条记录实测值；404 视为路由未注册）`)}`);
    const methodStats = new Map();
    let staleHint = false;
    for (const route of ROUTES) {
        const wrongMethod = route.method === 'GET' ? 'POST' : 'GET';
        const urlPath = `${PREFIX}${route.path}`;
        const result = await probe(opts.baseUrl, wrongMethod, urlPath, opts.timeoutMs);
        const line = `${wrongMethod.padEnd(4)} ${urlPath} ${dim(`（已注册方法 ${route.method}）`)}`;
        if (!result.ok) {
            record(false, `${line} → 请求失败：${result.reason}`);
            continue;
        }
        methodStats.set(result.status, (methodStats.get(result.status) ?? 0) + 1);
        const allowNote = result.allow !== '' ? ` · Allow: ${result.allow}` : '';
        if (result.status === 401) {
            record(true, `${line} → ${describeResult(result)} ${dim('（实测：鉴权先于方法校验）')}`);
        }
        else if (result.status === 405) {
            record(true, `${line} → ${describeResult(result)}${dim(`（实测：方法校验生效${allowNote}）`)}`);
        }
        else if (result.status === 403) {
            record(true, `${line} → ${describeResult(result)} ${dim('（实测 403：拒绝访问，按实测记录）')}`);
        }
        else {
            if (result.status === 404)
                staleHint = true;
            record(false, `${line} → ${describeResult(result)}（期望 401 或 405）`, [
                `body: ${snippet(result) || '(空)'} | ${route.line}`,
            ]);
        }
    }
    if (methodStats.size > 0) {
        const summary = [...methodStats.entries()].sort((a, b) => a[0] - b[0]).map(([status, count]) => `${status}×${count}`).join('，');
        console.log(dim(`  非法方法实测分布：${summary}`));
    }

    // ---- 汇总 ----
    const failed = failures.length;
    console.log(`\n${bold('===== 汇总 =====')}`);
    console.log(`路由 ${ROUTES.length} 条 + 未注册路径 ${UNKNOWN_PATHS.length} 条 + 非法方法 ${ROUTES.length} 条${opts.withBackend ? ' + 后端自测门 1 项' : ''}`);
    console.log(`PASS ${passed} / FAIL ${failed} / 共 ${total}`);
    if (failed === 0) {
        console.log(green('结论：全部通过（退出码 0）'));
        return 0;
    }
    console.log(red('结论：存在失败（退出码 1）'));
    for (const item of failures)
        console.log(`  ${red('-')} ${item}`);
    if (staleHint)
        console.log(dim('  提示：已注册路由出现 404（且同路径其它方法也 404/405）通常说明宿主仍在运行旧版插件——请先完成「停用→启用」真翻转并重启 DSH，再以新端口重跑。'));
    return 1;
}

/**
 * --self-test：在 127.0.0.1 临时端口起内建 mock，验证三种宿主行为的判定结果。
 * 不访问真实宿主，不读写任何插件状态/文件。
 */
async function runSelfTest() {
    console.log(bold('dev-team-chat verify-http.mjs 自检（内建 mock · 仅 127.0.0.1 临时端口 · 不触碰真实宿主）'));
    console.log(`Node ${process.version} · 被测脚本 ${SELF_PATH}`);
    const results = [];
    const check = (name, ok, detail) => {
        results.push({ name, ok });
        console.log(`  ${ok ? green('PASS') : red('FAIL')}  ${name}${detail ? ` ${dim(`（${detail}）`)}` : ''}`);
    };
    const startMock = async (mode) => {
        const received = [];
        const server = http.createServer((req, res) => {
            if (mode === 'silent') {
                req.resume();
                return; // 永不响应，触发客户端超时
            }
            const chunks = [];
            req.on('data', chunk => { chunks.push(chunk); });
            req.on('end', () => {
                const body = Buffer.concat(chunks).toString('utf8');
                received.push({ method: req.method, url: req.url, headers: req.headers, body });
                if (mode === 'leaky' && req.method === 'GET' && req.url === `${PREFIX}/state`) {
                    res.writeHead(200, { 'content-type': 'application/json' });
                    res.end(JSON.stringify({ ok: true, leak: true }));
                    return;
                }
                const pathname = String(req.url ?? '/').split('?')[0];
                const route = ROUTES.find(r => `${PREFIX}${r.path}` === pathname);
                if (route === undefined) {
                    res.writeHead(404, { 'content-type': 'application/json' });
                    res.end(JSON.stringify({ error: 'not found' }));
                    return;
                }
                if (route.method !== req.method) {
                    res.writeHead(405, { 'content-type': 'application/json', allow: route.method });
                    res.end(JSON.stringify({ error: 'method not allowed' }));
                    return;
                }
                if (mode === 'healthy' && req.method === 'GET' && req.url === `${PREFIX}/export`) {
                    res.writeHead(403, { 'content-type': 'application/json' });
                    res.end(JSON.stringify({ error: 'forbidden (mock: 实测 403 分支)' }));
                    return;
                }
                res.writeHead(401, { 'content-type': 'application/json' });
                res.end(JSON.stringify({ error: 'unauthorized' }));
            });
        });
        await new Promise((resolve, reject) => {
            server.once('error', reject);
            server.listen(0, '127.0.0.1', resolve);
        });
        const address = server.address();
        return {
            server,
            received,
            baseUrl: `http://127.0.0.1:${address.port}`,
            close: async () => {
                server.closeAllConnections?.();
                await new Promise(resolve => server.close(resolve));
            },
        };
    };
    // 注意：必须用异步 spawn——mock 服务跑在本进程事件循环里，spawnSync 会阻塞它导致
    // 子进程连接超时（自检第一版就踩了这个坑）。
    const runChild = (args) => new Promise((resolve) => {
        const child = spawn(process.execPath, [SELF_PATH, ...args], {
            env: { ...process.env, NO_COLOR: '1' },
            stdio: ['ignore', 'pipe', 'pipe'],
        });
        let stdout = '';
        let stderr = '';
        let timedOut = false;
        const timer = setTimeout(() => {
            timedOut = true;
            child.kill();
        }, 30000);
        child.stdout.setEncoding('utf8');
        child.stderr.setEncoding('utf8');
        child.stdout.on('data', chunk => { stdout += chunk; });
        child.stderr.on('data', chunk => { stderr += chunk; });
        child.on('error', (error) => {
            clearTimeout(timer);
            resolve({ status: null, signal: null, stdout, stderr: stderr + String(error), timedOut });
        });
        child.on('close', (code, signal) => {
            clearTimeout(timer);
            resolve({ status: code, signal, stdout, stderr, timedOut });
        });
    });

    // 1) healthy：18 条 401 + 4 条 404 + 18 条非法方法 405 → 40/40，退出码 0
    const healthy = await startMock('healthy');
    try {
        const run = await runChild([healthy.baseUrl, '--timeout=3000']);
        const out = `${run.stdout ?? ''}${run.stderr ?? ''}`;
        check('healthy mock：退出码 0', run.status === 0, `status=${run.status}`);
        check('healthy mock：PASS 40 / FAIL 0 / 共 40', /PASS 40 \/ FAIL 0 \/ 共 40/.test(out));
        check('healthy mock：含 /team/delete 的 401 与非法方法探针', /PASS\s+POST\s+\/plugins\/dev-team-chat\/team\/delete\s+→\s+401/.test(out) && /PASS\s+GET\s+\/plugins\/dev-team-chat\/team\/delete.*→\s+405/.test(out));
        check('healthy mock：非法方法实测 405 并带 Allow', /405\s+Method Not Allowed/i.test(out) && /Allow: POST/i.test(out));
        check('healthy mock：实测 403 分支计 PASS 并注明', /PASS\s+GET\s+\/plugins\/dev-team-chat\/export\s+→\s+403/.test(out) && /实测 403/.test(out));
        const leaks = healthy.received.filter(item => item.headers.cookie !== undefined || item.headers.authorization !== undefined);
        const badPosts = healthy.received.filter(item => item.method === 'POST' && item.body !== '{}');
        check('请求卫生：共 41 次请求（1 预检 + 40 探针）且均无 Cookie/Authorization', healthy.received.length === 41 && leaks.length === 0, `requests=${healthy.received.length}, 带凭据=${leaks.length}`);
        check('请求卫生：所有 POST 体均为空 JSON {}', badPosts.length === 0, `异常 POST=${badPosts.length}`);
        if (run.status !== 0)
            console.log(dim(out.split('\n').filter(line => line.includes('FAIL') || line.includes('汇总') || line.includes('PASS ')).slice(0, 12).join('\n')));
    }
    finally {
        await healthy.close();
    }

    // 2) leaky：GET /state 泄漏 200 → FAIL 1，退出码 1
    const leaky = await startMock('leaky');
    try {
        const run = await runChild([leaky.baseUrl, '--timeout=3000']);
        const out = `${run.stdout ?? ''}${run.stderr ?? ''}`;
        check('leaky mock：退出码 1', run.status === 1, `status=${run.status}`);
        check('leaky mock：PASS 39 / FAIL 1 / 共 40', /PASS 39 \/ FAIL 1 \/ 共 40/.test(out));
        check('leaky mock：失败项指到 GET /state 200', /FAIL\s+GET\s+\/plugins\/dev-team-chat\/state\s+→\s+200/.test(out));
    }
    finally {
        await leaky.close();
    }

    // 3) silent：宿主挂起不响应 → 预检超时，退出码 2，不逐条刷 FAIL
    const silent = await startMock('silent');
    try {
        const run = await runChild([silent.baseUrl, '--timeout=250']);
        const out = `${run.stdout ?? ''}${run.stderr ?? ''}`;
        check('silent mock：退出码 2', run.status === 2, `status=${run.status}`);
        check('silent mock：提示「无法连接宿主」+ 超时毫秒数', /无法连接宿主/.test(out) && /请求超时（250ms 内无响应）/.test(out));
        check('silent mock：不逐条刷 FAIL 通道', !/\bFAIL\b/.test(out));
    }
    finally {
        await silent.close();
    }

    // 4) refused：先占一个临时端口拿到端口号再关闭（无监听），验证连接被拒 → 退出码 2
    const probePort = await new Promise((resolve, reject) => {
        const server = http.createServer();
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const port = server.address().port;
            server.close(() => resolve(port));
        });
    });
    const refused = await runChild([`http://127.0.0.1:${probePort}`, '--timeout=1500']);
    const refusedOut = `${refused.stdout ?? ''}${refused.stderr ?? ''}`;
    check('refused mock：退出码 2', refused.status === 2, `status=${refused.status}`);
    check('refused mock：提示「无法连接宿主」+ 连接被拒绝', /无法连接宿主/.test(refusedOut) && /连接被拒绝（ECONNREFUSED）/.test(refusedOut));
    check('refused mock：不逐条刷 FAIL 通道', !/\bFAIL\b/.test(refusedOut));

    const failed = results.filter(item => !item.ok);
    console.log(`\n${bold('===== 自检汇总 =====')}`);
    console.log(`PASS ${results.length - failed.length} / FAIL ${failed.length} / 共 ${results.length}`);
    if (failed.length === 0) {
        console.log(green('结论：verify-http.mjs 自检全部通过（退出码 0）'));
        return 0;
    }
    console.log(red('结论：verify-http.mjs 自检存在失败（退出码 1）'));
    return 1;
}

async function main() {
    let opts;
    try {
        opts = parseArgs(process.argv.slice(2));
        if (opts.help) {
            printHelp();
            process.exitCode = 0;
            return;
        }
        if (opts.selfTest) {
            process.exitCode = await runSelfTest();
            return;
        }
        opts.baseUrl = normalizeBaseUrl(opts.baseUrl);
    }
    catch (error) {
        console.error(`参数错误：${error.message}`);
        console.error('用法：node scripts/verify-http.mjs [baseUrl] [--with-backend] [--timeout=<ms>] 或 --self-test（--help 查看说明）');
        process.exitCode = 2;
        return;
    }
    process.exitCode = await runProbeSuite(opts);
}

await main();
