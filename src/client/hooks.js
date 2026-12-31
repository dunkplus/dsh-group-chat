// 订阅宿主当前会话和模型目录，并封装团队/群聊轮询与即时刷新。
import { React } from "./runtime.js";
import { STATE_URL, CHAT_URL, EMPTY_SNAPSHOT } from "./constants.js";
import { fetchJson } from "./api.js";

const EMPTY_TEAM_STATE = { rows: [], error: null, loaded: false };
const EMPTY_TEAM_CHAT = { messages: [], error: null, loaded: false, fetchedAt: 0 };

// 立即刷新会取代旧请求；轮询正在读取时不启动第二个请求。
function usePanelPolling(fetchSnapshot, initial, interval) {
    const [snapshot, setSnapshot] = React.useState(initial);
    const loader = React.useRef(null);
    const refresh = React.useCallback(() => loader.current?.(), []);
    React.useEffect(() => {
        if (fetchSnapshot === null) return;
        let current;
        const load = async () => {
            current?.abort();
            const request = new AbortController();
            current = request;
            const fetchedAt = Date.now();
            try {
                const data = await fetchSnapshot(request.signal);
                if (request.signal.aborted) return;
                setSnapshot({ owner: fetchSnapshot, ...data, loaded: true, error: null, fetchedAt });
                return data;
            }
            catch (error) {
                if (request.signal.aborted) return;
                setSnapshot((previous) => ({ ...(previous.owner === fetchSnapshot ? previous : initial), owner: fetchSnapshot, loaded: true, error: String(error) }));
            }
            finally {
                if (current === request) current = undefined;
            }
        };
        loader.current = load;
        void load();
        const timer = window.setInterval(() => { if (current === undefined) void load(); }, interval);
        return () => { current?.abort(); loader.current = null; window.clearInterval(timer); };
    }, [fetchSnapshot, initial, interval]);
    return [snapshot.owner === fetchSnapshot ? snapshot : initial, refresh];
}

async function fetchTeamSnapshot(signal) {
    const body = await fetchJson(STATE_URL, { signal });
    const workspaces = [body, ...(body.otherWorkspaces ?? [])];
    const rows = workspaces.flatMap(({ workspace, teams }) => (teams ?? []).map((team) => ({ ...team, workspace })));
    return { rows };
}

function useTeamState() {
    return usePanelPolling(fetchTeamSnapshot, EMPTY_TEAM_STATE, 5000);
}

function useChatTail(workspace, teamId) {
    const load = React.useMemo(() => {
        if (!teamId) return null;
        const query = new URLSearchParams({ team: teamId, workspace, limit: "200" });
        return async (signal) => {
            const { chat } = await fetchJson(`${CHAT_URL}?${query}`, { signal });
            return { messages: Array.isArray(chat) ? chat.filter((record) => record && typeof record === "object" && !Array.isArray(record)) : [] };
        };
    }, [workspace, teamId]);
    return usePanelPolling(load, EMPTY_TEAM_CHAT, 3000);
}

function useMountedSession(sidebarRight) {
    const mounted = sidebarRight?.mounted;
    const getSnapshot = React.useCallback(() => mounted?.getSnapshot?.() ?? null, [mounted]);
    const subscribe = React.useCallback((callback) => mounted?.subscribe?.(callback) ?? (() => {}), [mounted]);
    return React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

function useModelCatalog(modelDirectories, captainSessionId) {
    var directory = React.useMemo(() => {
        if (modelDirectories === undefined || captainSessionId === undefined)
            return undefined;
        try {
            return modelDirectories.directoryFor(captainSessionId);
        }
        catch {
            return undefined;
        }
    }, [modelDirectories, captainSessionId]);
    React.useEffect(() => {
        directory?.load?.().catch(() => undefined);
    }, [directory]);
    var getSnapshot = React.useCallback(() => directory?.store?.getSnapshot?.() ?? EMPTY_SNAPSHOT, [directory]);
    var subscribe = React.useCallback((callback) => {
        if (directory?.store?.subscribe === undefined)
            return () => undefined;
        return directory.store.subscribe(callback);
    }, [directory]);
    return React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export { useTeamState, useChatTail, useMountedSession, useModelCatalog };
