// 管理本地庆祝偏好、短提示音和面板内的轻量彩带，不影响操作结果。
import { React, h } from "./runtime.js";
import { readPanelPreference, writePanelPreference } from "./appearance.js";
import { createReviewWatcher, createTeamCreationWatcher } from "./celebrationModel.js";

const CELEBRATION_PREF = "dev-team-chat.celebration";
const CELEBRATION_DURATION = 1000;
const CELEBRATION_MOTION = "(prefers-reduced-motion: reduce)";
const CELEBRATION_PARTICLES = Array.from({ length: 18 }, (_, index) => ({
    "--dtc-spray-mid-x": `${(index - 8.5) * 9}px`,
    "--dtc-spray-mid-y": `${(index % 4) * 9 - 24}px`,
    "--dtc-spray-x": `${(index - 8.5) * 15}px`,
    "--dtc-spray-y": `${72 + (index % 6) * 11}px`,
    "--dtc-spray-spin": `${(index % 2 ? 1 : -1) * (160 + index * 13)}deg`,
}));

function useCelebrationMotion() {
    const [reduced, setReduced] = React.useState(() => window.matchMedia?.(CELEBRATION_MOTION).matches === true);
    React.useEffect(() => {
        const query = window.matchMedia?.(CELEBRATION_MOTION);
        if (!query) return;
        const update = () => setReduced(query.matches);
        query.addEventListener?.("change", update);
        update();
        return () => query.removeEventListener?.("change", update);
    }, []);
    return reduced;
}

function unlockCelebrationAudio(audio) {
    try {
        const Audio = window.AudioContext ?? window.webkitAudioContext;
        if (!Audio) return;
        if (audio.current === null || audio.current.state === "closed") audio.current = new Audio();
        if (audio.current.state !== "running") void audio.current.resume().catch(() => undefined);
    }
    catch {
        // 播放受限时仍可显示彩带，不影响派单、建群或验收。
    }
}

function playCelebrationTone(context, kind) {
    if (context?.state !== "running") return;
    try {
        const now = context.currentTime;
        const ends = now + 0.21;
        const oscillator = context.createOscillator();
        const envelope = context.createGain();
        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(kind === "create" ? 550 : 710, now);
        oscillator.frequency.exponentialRampToValueAtTime(980, ends);
        envelope.gain.setValueAtTime(0.001, now);
        envelope.gain.exponentialRampToValueAtTime(0.055, now + 0.025);
        envelope.gain.exponentialRampToValueAtTime(0.001, ends);
        oscillator.connect(envelope);
        envelope.connect(context.destination);
        oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
        oscillator.start(now);
        oscillator.stop(ends);
    }
    catch {
        // AudioContext 可能已关闭、挂起或被宿主限制；不追播旧事件。
    }
}

function clearCelebrationResources(audio, timer) {
    if (timer.current !== undefined) window.clearTimeout(timer.current);
    timer.current = undefined;
    const context = audio.current;
    audio.current = null;
    try {
        if (context && context.state !== "closed") void context.close().catch(() => undefined);
    }
    catch {
        // 不支持关闭的环境也不应影响面板卸载。
    }
}

function useCelebration() {
    const [enabled, setEnabled] = React.useState(() => readPanelPreference(CELEBRATION_PREF) !== "0");
    const [burst, setBurst] = React.useState(0);
    const reduced = useCelebrationMotion();
    const audio = React.useRef(null);
    const timer = React.useRef(undefined);
    const allowed = React.useRef(false);
    const permitted = enabled && !reduced;
    React.useLayoutEffect(() => {
        allowed.current = permitted;
        if (permitted) return;
        clearCelebrationResources(audio, timer);
        setBurst(0);
    }, [permitted]);
    React.useLayoutEffect(() => () => {
        allowed.current = false;
        clearCelebrationResources(audio, timer);
    }, []);
    const unlock = (event) => { if (allowed.current && event.nativeEvent.isTrusted) unlockCelebrationAudio(audio); };
    const celebrate = React.useCallback((kind) => {
        // 异步建群请求完成时也读取最新的开关和系统设置。
        if (!allowed.current || document.visibilityState === "hidden" || window.matchMedia?.(CELEBRATION_MOTION).matches) return;
        if (timer.current !== undefined) window.clearTimeout(timer.current);
        setBurst((current) => current + 1);
        timer.current = window.setTimeout(() => { timer.current = undefined; setBurst(0); }, CELEBRATION_DURATION);
        playCelebrationTone(audio.current, kind);
    }, []);
    const toggle = () => {
        // 开启开关的点击本身也可作为音频解锁手势。
        if (!enabled && !reduced) unlockCelebrationAudio(audio);
        if (enabled) allowed.current = false;
        writePanelPreference(CELEBRATION_PREF, enabled ? "0" : "1");
        setEnabled(!enabled);
    };
    return { enabled, reduced, burst: permitted ? burst : 0, celebrate, toggle, unlock };
}

function useReviewCelebration(chat, celebrate) {
    const [watch] = React.useState(createReviewWatcher);
    React.useEffect(() => {
        if (chat.loaded && chat.error === null && watch(chat.messages)) celebrate("review");
    }, [chat, celebrate, watch]);
}

function useCreationCelebration(state, sessionId, celebrate) {
    const [watch] = React.useState(createTeamCreationWatcher);
    React.useEffect(() => {
        if (state.loaded && state.error === null && watch.observe(state.rows, state.fetchedAt, sessionId)) celebrate("create");
    }, [state, sessionId, watch, celebrate]);
    return (team) => { if (watch.confirm(team)) celebrate("create"); };
}

function CelebrationToggle({ enabled, reduced, toggle }) {
    return h("button", { type: "button", className: "dtc-celebration-toggle", role: "switch", "aria-label": "音效和彩带", "aria-checked": enabled, onClick: toggle,
        title: reduced ? "系统已开启减少动态效果，本面板不播放音效和彩带。" : "设置验收通过和新建群聊时的庆祝效果" },
    `音效/彩带：${enabled ? reduced ? "已降级" : "开" : "关"}`);
}

function CelebrationBurst({ burst }) {
    if (!burst) return null;
    return h("div", { className: "dtc-celebration", "aria-hidden": true },
        h("div", { key: burst, className: "dtc-celebration-spray" }, CELEBRATION_PARTICLES.map((style, index) => h("span", { key: index, style }))));
}

export { useCelebration, useReviewCelebration, useCreationCelebration, CelebrationToggle, CelebrationBurst };
