// 集中管理单个团队的操作反馈和跨卡片的验收锁。
import { React } from "./runtime.js";
import { panelErrorText, teamPost } from "./api.js";
import { panelOutcome } from "./panelModel.js";

function useTeamInteractions(row, refreshState, refreshChat) {
    const [notice, setNotice] = React.useState(null);
    const [reviewing, setReviewing] = React.useState(new Set());
    const reviewLocks = React.useRef(new Set());
    const refresh = () => Promise.all([refreshState(), refreshChat()]);
    const complete = (action, body) => {
        setNotice(panelOutcome(action, body));
        return refresh();
    };
    const review = async (task, verdict, note) => {
        const locks = reviewLocks.current;
        if (row.dissolvedAt || task.status !== "reported" || locks.has(task.id) || (verdict === "revision" && !note.trim())) return false;
        locks.add(task.id);
        setReviewing(new Set(locks));
        setNotice(null);
        try {
            const body = await teamPost(row, "/task/review", { taskId: task.id, verdict, note });
            await complete(verdict, body);
            return body.task?.status !== "reported";
        }
        catch (error) {
            setNotice({ text: panelErrorText(error), error: true });
            // 并发验收可能已结束；刷新状态，避免用户对过期卡片重复操作。
            if (error?.status === 409) await refreshState();
            return false;
        }
        finally {
            locks.delete(task.id);
            setReviewing(new Set(locks));
        }
    };
    // 连续按键可能早于下一次渲染，此时也要读取同步锁。
    return { notice, dismissNotice: () => setNotice(null), complete, review, isReviewBusy: (id) => reviewing.has(id) || reviewLocks.current.has(id) };
}

export { useTeamInteractions };
