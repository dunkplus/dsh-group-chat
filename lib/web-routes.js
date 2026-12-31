/**
 * web-routes.js — 面板 HTTP 路由的公共底座。
 *
 * 提供四样能力：
 *  - RequestBodyError / readJsonRequest：带大小上限的请求体收集与 JSON 对象解析；
 *  - writeJsonWithEtag：带弱 ETag 的 JSON 响应（支持 If-None-Match 命中 304）；
 *  - authenticatedWebRoutes：给路由统一套上鉴权、方法白名单与最外层异常兜底；
 *  - 兼容两种宿主路由鉴权形态：handler 第三个参数传入的已准入 peer，
 *    或者旧宿主的 connection 闸门对象（requestRejection / admit）。
 */
import { createHash } from 'node:crypto';

/** 请求体读取失败时抛出的错误；status 是建议回给客户端的 HTTP 状态码。 */
export class RequestBodyError extends Error {
    status;
    constructor(message, status) {
        super(message);
        this.status = status;
    }
}

/** 判断一个字符码是否允许出现在 ETag 的引号内。 */
function isOpaqueTagCode(code) {
    return code === 0x21 || (code >= 0x23 && code <= 0x7e) || (code >= 0x80 && code <= 0xff);
}

/**
 * 判断 If-None-Match 头里是否列出了指定的强标签。
 * 支持 `*`、逗号分隔的多个条目、W/ 弱前缀；引号内的逗号属于标签内容，不当作分隔符。
 * 出现无法解析的条目时整个头视为不匹配。
 */
function matchesEntityTagList(header, tag) {
    if (header === undefined)
        return false;
    if (header.trim() === '*')
        return true;
    let cursor = 0;
    let matched = false;
    while (cursor < header.length) {
        while (header[cursor] === ' ' || header[cursor] === '\t')
            cursor += 1;
        if (header.startsWith('W/', cursor))
            cursor += 2;
        if (header[cursor] === '"') {
            const open = cursor;
            cursor += 1;
            while (cursor < header.length && isOpaqueTagCode(header.charCodeAt(cursor)))
                cursor += 1;
            if (header[cursor] !== '"')
                return false;
            cursor += 1;
            if (header.slice(open, cursor) === tag)
                matched = true;
        }
        while (header[cursor] === ' ' || header[cursor] === '\t')
            cursor += 1;
        if (cursor < header.length && header[cursor] === ',') {
            cursor += 1;
            continue;
        }
        if (cursor === header.length)
            return matched;
        return false;
    }
    return matched;
}

/** 计算响应体的强 ETag（sha256 的 base64url 形式，带双引号）。 */
function strongTagOf(body) {
    return `"${createHash('sha256').update(body).digest('base64url')}"`;
}

/**
 * 写出带 ETag 的 JSON 响应：始终 `cache-control: no-store`、etag 用 W/ 弱形式；
 * GET / HEAD 请求若 If-None-Match 命中当前标签则回 304（无响应体），否则回 200 + JSON。
 */
export function writeJsonWithEtag(req, res, body) {
    const tag = strongTagOf(body);
    const validators = { 'cache-control': 'no-store', etag: `W/${tag}` };
    if ((req.method === 'GET' || req.method === 'HEAD')
        && matchesEntityTagList(req.headers['if-none-match'], tag)) {
        res.writeHead(304, validators);
        res.end();
        return;
    }
    res.writeHead(200, { ...validators, 'content-type': 'application/json; charset=utf-8' });
    res.end(body);
}

/** 收集请求体文本：超过 maxBytes 回 413，中途 abort / 出错回 400。 */
function collectRequestBody(req, maxBytes) {
    return new Promise((resolve, reject) => {
        const parts = [];
        let received = 0;
        let finished = false;
        const detach = () => {
            req.off('data', onData);
            req.off('end', onEnd);
            req.off('aborted', onAborted);
            req.off('error', onError);
        };
        const settle = (failure) => {
            if (finished)
                return;
            finished = true;
            detach();
            if (failure === undefined) {
                resolve(Buffer.concat(parts).toString('utf8'));
                return;
            }
            parts.length = 0;
            // 请求流可能还有后续分片：静默吞掉错误并持续排空，避免继续缓冲。
            req.once('error', () => { });
            req.resume();
            reject(failure);
        };
        const onData = (chunk) => {
            const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            received += buffer.length;
            if (received > maxBytes)
                settle(new RequestBodyError('request body is too large', 413));
            else
                parts.push(buffer);
        };
        const onEnd = () => settle();
        const onAborted = () => settle(new RequestBodyError('request body was aborted', 400));
        const onError = () => settle(new RequestBodyError('invalid request body', 400));
        req.on('data', onData);
        req.once('end', onEnd);
        req.once('aborted', onAborted);
        req.once('error', onError);
    });
}

/** 解析请求体文本：空白视为空对象；必须解析出普通对象（数组、null、标量都拒绝）。 */
function parseJsonObject(raw) {
    let value;
    try {
        value = raw.trim() === '' ? {} : JSON.parse(raw);
    }
    catch {
        throw new RequestBodyError('invalid JSON', 400);
    }
    if (typeof value !== 'object' || value === null || Array.isArray(value))
        throw new RequestBodyError('body must be an object', 400);
    return value;
}

/**
 * 读取并解析 JSON 请求体，返回对象；默认上限 1,000,000 字节。
 * 超限抛 RequestBodyError(413)；语法错误 / 非对象 / 中断抛 RequestBodyError(400)。
 */
export async function readJsonRequest(req, maxBytes = 1_000_000) {
    const raw = await collectRequestBody(req, maxBytes);
    return parseJsonObject(raw);
}

/** 已准入 peer 的拒绝判断：信号已中止 → 401；主体不是 owner → 403；否则放行。 */
function rejectAdmittedPeer(peer) {
    if (peer.signal?.aborted === true)
        return 401;
    const principal = peer.principal;
    if (principal?.kind !== undefined && principal.kind !== 'owner')
        return 403;
    return undefined;
}

/**
 * 算出请求的鉴权拒绝状态码；undefined 表示放行。
 * peer 已由宿主传入时只看 peer；否则退回 connection 闸门：
 *  - 无闸门（未装配 / 服务缺失）→ 503；
 *  - 旧宿主提供 requestRejection(req) → 用它的返回值；
 *  - 新宿主提供 admit(req) → 看返回的 { rejection } 或 { peer }；
 *  - 调用闸门抛错（例如缺少注入）→ 503，宁可拒绝也不放行。
 */
function resolveRejection(gate, req, peer) {
    if (peer !== undefined)
        return rejectAdmittedPeer(peer);
    if (gate === undefined)
        return 503;
    if (typeof gate.requestRejection === 'function')
        return gate.requestRejection(req);
    if (typeof gate.admit === 'function') {
        try {
            const admission = gate.admit(req);
            if ('rejection' in admission)
                return admission.rejection;
            return rejectAdmittedPeer(admission.peer);
        }
        catch {
            return 503;
        }
    }
    return 503;
}

/** 鉴权拒绝状态对应的响应文案（未列出的状态统一按 forbidden 处理）。 */
function rejectionErrorText(status) {
    if (status === 503)
        return 'authentication unavailable';
    if (status === 401)
        return 'unauthorized';
    return 'forbidden';
}

/** 请求方法是否在允许列表内（统一转大写后比较）。 */
function methodIsAllowed(allowedMethods, rawMethod) {
    const actual = String(rawMethod ?? 'GET').toUpperCase();
    return allowedMethods.includes(actual);
}

/**
 * 生成挂在宿主 webServer 上的路由注册器。
 * @param server   宿主 webServer（需有 register 方法）
 * @param connection 取 connection 闸门的函数（每次请求时调用）
 * @param onError  未捕获异常的日志回调 (error, req) => void
 * @returns {{ register(route): unknown }}
 */
export function authenticatedWebRoutes(server, connection, onError) {
    /** 写 JSON 响应（带 no-store）。 */
    const sendJson = (res, status, payload, extraHeaders = {}) => {
        res.writeHead(status, {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'no-store',
            ...extraHeaders,
        });
        res.end(JSON.stringify(payload));
    };
    /** 通知日志钩子；钩子自身抛错不影响响应。 */
    const reportError = (error, req) => {
        if (typeof onError !== 'function')
            return;
        try {
            onError(error, req);
        }
        catch {
            // 忽略日志回调异常。
        }
    };
    /** 包一层统一的 handler：鉴权 → 方法校验 → 业务 handler → 最外层 500 兜底。 */
    const wrapHandler = (routeHandler, allowedMethods) => async (req, res, peer) => {
        try {
            const rejection = resolveRejection(connection(), req, peer);
            if (rejection !== undefined) {
                sendJson(res, rejection, { error: rejectionErrorText(rejection) });
                return;
            }
            if (allowedMethods !== undefined && !methodIsAllowed(allowedMethods, req.method)) {
                sendJson(res, 405, { error: 'method not allowed' }, { allow: allowedMethods.join(', ') });
                return;
            }
            await routeHandler(req, res, peer);
        }
        catch (error) {
            // 任何业务异常都必须变成响应，不能把 reject 抛回宿主。
            reportError(error, req);
            try {
                if (!res.headersSent) {
                    sendJson(res, 500, { error: 'internal error', code: 'internal_error' });
                }
                else if (typeof res.end === 'function' && res.writableEnded !== true) {
                    res.end();
                }
            }
            catch {
                // 响应头已发且流也不可写：只能放弃。
            }
        }
    };
    return {
        register(route) {
            // method / methods 是插件侧的方法声明元数据，不传给宿主；宿主只认 path/kind/auth/handler。
            const { method, methods, handler: routeHandler, ...hostRoute } = route;
            const allowedMethods = methods ?? (method === undefined ? undefined : [method]);
            return server.register({
                ...hostRoute,
                auth: route.auth ?? 'required',
                handler: wrapHandler(routeHandler, allowedMethods),
            });
        },
    };
}
