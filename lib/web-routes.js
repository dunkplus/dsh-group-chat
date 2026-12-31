/**
 * dev-team-chat web 路由底座：鉴权包装 + ETag JSON 响应 + 请求体读取。
 *
 * 移植自 @nanmicoder/dsh-agent-teams (MIT) lib/web-routes.js（原样复用，
 * 仅改注释与本文件头），原版权归 程序员阿江 (Relakkes)，见 LICENSE。
 */
import { createHash } from 'node:crypto';
export class RequestBodyError extends Error {
    status;
    constructor(message, status) {
        super(message);
        this.status = status;
    }
}
/** Bound memory while draining oversized requests so the route can return 413. */
export async function readJsonRequest(req, maxBytes = 1_000_000) {
    const raw = await new Promise((resolve, reject) => {
        let size = 0;
        let settled = false;
        const chunks = [];
        const finish = (error) => {
            if (settled)
                return;
            settled = true;
            req.off('data', onData);
            req.off('end', onEnd);
            req.off('aborted', onAborted);
            req.off('error', onError);
            if (error) {
                chunks.length = 0;
                // IncomingMessage may still receive data; discard it without buffering.
                req.once('error', () => { });
                req.resume();
                reject(error);
            }
            else {
                resolve(Buffer.concat(chunks).toString('utf8'));
            }
        };
        const onData = (chunk) => {
            const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            size += part.length;
            if (size > maxBytes)
                finish(new RequestBodyError('request body is too large', 413));
            else
                chunks.push(part);
        };
        const onEnd = () => finish();
        const onAborted = () => finish(new RequestBodyError('request body was aborted', 400));
        const onError = () => finish(new RequestBodyError('invalid request body', 400));
        req.on('data', onData);
        req.once('end', onEnd);
        req.once('aborted', onAborted);
        req.once('error', onError);
    });
    let value;
    try {
        value = raw.trim() === '' ? {} : JSON.parse(raw);
    }
    catch {
        throw new RequestBodyError('invalid JSON', 400);
    }
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        throw new RequestBodyError('body must be an object', 400);
    }
    return value;
}
function matchesEntityTagList(header, tag) {
    if (header === undefined)
        return false;
    if (header.trim() === '*')
        return true;
    // A comma can be part of the quoted opaque tag. Consume whole list entries
    // and compare their quoted values, accepting either weak or strong spelling.
    const entry = /[ \t]*(?:(?:W\/)?("[\x21\x23-\x7e\x80-\xff]*"))?[ \t]*(?:,|$)/y;
    let matched = false;
    while (entry.lastIndex < header.length) {
        const parsed = entry.exec(header);
        if (parsed === null)
            return false;
        matched ||= parsed[1] === tag;
    }
    return matched;
}
/** Revalidate a current JSON representation across both identity and gzip delivery. */
export function writeJsonWithEtag(req, res, body) {
    const tag = `"${createHash('sha256').update(body).digest('base64url')}"`;
    const headers = { 'cache-control': 'no-store', etag: `W/${tag}` };
    if ((req.method === 'GET' || req.method === 'HEAD')
        && matchesEntityTagList(req.headers['if-none-match'], tag)) {
        res.writeHead(304, headers);
        res.end();
        return;
    }
    res.writeHead(200, { ...headers, 'content-type': 'application/json; charset=utf-8' });
    res.end(body);
}
function rejectAdmittedPeer(peer) {
    if (peer.signal?.aborted === true)
        return 401;
    if (peer.principal?.kind !== undefined && peer.principal.kind !== 'owner')
        return 403;
    return undefined;
}
function resolveRequestRejection(gate, req, peer) {
    // Harness 0.2.3+ authenticates auth:'required' routes in WebServer (via Connection's
    // own fiber) and passes the admitted Peer as the third handler argument (#366).
    if (peer !== undefined)
        return rejectAdmittedPeer(peer);
    // Missing/disposing Connection is an assembly failure, never an
    // invitation to expose workspace state or accept plan mutations.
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
            // Calling Connection.admit() from a plugin fiber without injecting
            // connection.authentication throws a Cordis guard error; fail closed.
            return 503;
        }
    }
    return 503;
}
/**
 * Enforce browser request authentication across both Harness route-auth models:
 * - Harness 0.2.3+ enforces `auth: 'required'` inside WebServer and supplies the admitted `peer`.
 * - Harness <= 0.2.2-rc.5 delivers raw requests without `peer` and checks `connection.requestRejection(req)`.
 */
export function authenticatedWebRoutes(server, connection, onError) {
    return {
        register(route) {
            // method / methods 是插件侧的路由元数据，不传给宿主（宿主只认 path/kind/auth/handler）。
            const { method, methods, handler: routeHandler, ...hostRoute } = route;
            const allowedMethods = methods ?? (method === undefined ? undefined : [method]);
            const reportError = (error, req) => {
                try {
                    onError?.(error, req);
                }
                catch {
                    // 日志回调自身异常不影响响应。
                }
            };
            const writeJson = (res, status, payload, extraHeaders = {}) => {
                res.writeHead(status, {
                    'content-type': 'application/json; charset=utf-8',
                    'cache-control': 'no-store',
                    ...extraHeaders,
                });
                res.end(JSON.stringify(payload));
            };
            return server.register({
                ...hostRoute,
                auth: route.auth ?? 'required',
                async handler(req, res, peer) {
                    try {
                        const rejection = resolveRequestRejection(connection(), req, peer);
                        if (rejection !== undefined) {
                            writeJson(res, rejection, { error: rejection === 503 ? 'authentication unavailable'
                                    : rejection === 401 ? 'unauthorized' : 'forbidden' });
                            return;
                        }
                        // F-16：显式校验 HTTP 方法，GET 路由不接受 POST/OPTIONS 等。
                        if (allowedMethods !== undefined) {
                            const actual = String(req.method ?? 'GET').toUpperCase();
                            if (!allowedMethods.includes(actual)) {
                                writeJson(res, 405, { error: 'method not allowed' }, { allow: allowedMethods.join(', ') });
                                return;
                            }
                        }
                        await routeHandler(req, res, peer);
                    }
                    catch (error) {
                        // F-4：最外层兜底——任何 handler 异常都必须落一个 500 JSON 响应，绝不向外 reject。
                        reportError(error, req);
                        try {
                            if (!res.headersSent) {
                                writeJson(res, 500, { error: 'internal error', code: 'internal_error' });
                            }
                            else if (typeof res.end === 'function' && res.writableEnded !== true) {
                                res.end();
                            }
                        }
                        catch {
                            // 响应已不可写：只能放弃，绝不能把异常抛回宿主。
                        }
                    }
                },
            });
        },
    };
}
