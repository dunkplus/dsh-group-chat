// 面板可见时记录最后读到的群聊时间；重开后只用本地时间戳和消息尾部生成摘要。
import { React } from "./runtime.js";
import { readPanelPreference, writePanelPreference } from "./appearance.js";
import { awayReportCounts } from "./panelModel.js";

function usePanelVisible(root) {
    const [visible, setVisible] = React.useState(false);
    React.useEffect(() => {
        const node = root.current;
        if (!node) return;
        let intersecting = typeof IntersectionObserver === "undefined" && node.getClientRects().length > 0;
        const update = () => setVisible(intersecting && !document.hidden);
        const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(([entry]) => {
            intersecting = entry.isIntersecting;
            update();
        });
        observer?.observe(node);
        document.addEventListener("visibilitychange", update);
        update();
        return () => { observer?.disconnect(); document.removeEventListener("visibilitychange", update); };
    }, [root]);
    return visible;
}

function useAwaySummary(teamKey, root, chat, pending) {
    const visible = usePanelVisible(root);
    const [summary, setSummary] = React.useState(null);
    const visit = React.useRef(null);
    const storageKey = `dev-team-chat.lastSeenAt.${encodeURIComponent(teamKey)}`;
    React.useEffect(() => {
        if (!visible || document.hidden) {
            visit.current = null;
            return;
        }
        if (visit.current === null) {
            visit.current = { startedAt: Date.now(), lastSeenAt: Number(readPanelPreference(storageKey)), evaluated: false };
            setSummary(null);
        }
        const current = visit.current;
        if (!chat.loaded || chat.error !== null || chat.fetchedAt < current.startedAt) return;
        if (!current.evaluated) {
            current.evaluated = true;
            setSummary(awayReportCounts(current.lastSeenAt, current.startedAt, chat.messages, pending));
        }
        if (chat.fetchedAt > Number(readPanelPreference(storageKey))) writePanelPreference(storageKey, String(chat.fetchedAt));
    }, [visible, chat, pending, storageKey]);
    return summary;
}

export { useAwaySummary };
