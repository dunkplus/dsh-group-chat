// 以本地时间显示今日事件，管理播放、暂停、拖动与清理。
import { React, h } from "../runtime.js";
import { LIVE_STUDIO_REPLAY, toggleStudioReplay, stepStudioReplay } from "../studioModel.js";

const STUDIO_STEP_MS = 950;
const studioTime = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });

function useStudioReplay(events) {
    const [replay, setReplay] = React.useState(LIVE_STUDIO_REPLAY);
    const latest = React.useRef(events);
    React.useLayoutEffect(() => { latest.current = events; }, [events]);
    React.useEffect(() => {
        if (!replay.playing) return;
        const timer = window.setInterval(() => setReplay((current) => stepStudioReplay(current, latest.current)), STUDIO_STEP_MS);
        return () => window.clearInterval(timer);
    }, [replay.playing]);
    const index = events.findIndex((event) => event.key === replay.key);
    return {
        index, playing: replay.playing,
        toggle: () => setReplay((current) => toggleStudioReplay(current, events)),
        seek: (position) => setReplay({ key: events[position]?.key ?? null, playing: false }),
        goLive: () => setReplay(LIVE_STUDIO_REPLAY),
    };
}

function StudioTimeline({ events, replay, chat }) {
    const { index, playing, toggle, seek, goLive } = replay;
    const last = events.length - 1;
    const current = index < 0 ? last : index;
    const firstVisible = Math.max(0, Math.min(current - 2, last - 4));
    const list = events.slice(firstVisible, firstVisible + 5);
    return h("section", { className: "dtc-view-block dtc-studio-timeline", "aria-label": "今日时间轴回放" },
        h("header", { className: "dtc-view-heading" }, h("h3", null, "今日时间轴"),
            h("span", { className: "dtc-kind" }, "本地时间 · 逐事件回放")),
        h("p", { className: "dtc-view-caption" }, "按最近 200 条群聊消息和任务快照整理。回放高亮事件涉及的工位，不改写当前任务状态。"),
        chat.error ? h("p", { className: "dtc-view-empty", role: "status" }, `群聊暂未更新：${chat.error}`) : null,
        last < 0 ? h("p", { className: "dtc-view-empty" }, chat.loaded ? "今天暂无可回放事件。" : "正在读取群聊事件…") :
            h("div", { className: "dtc-timeline-controls" },
                h("div", { className: "dtc-timeline-top" },
                    h("button", { type: "button", onClick: toggle }, playing ? "暂停" : "播放"),
                    h("button", { type: "button", onClick: goLive, disabled: index < 0 && !playing }, "回到实时"),
                    h("span", { className: "dtc-view-caption" }, index < 0 ? `实时 · ${events.length} 项` : `回放 ${index + 1}/${events.length}`)),
                h("input", { type: "range", min: 0, max: last, step: 1, value: current, disabled: last === 0,
                    "aria-label": "拖动到事件", "aria-valuetext": `${current + 1}/${events.length} · ${studioTime.format(events[current].ts)}`,
                    onChange: (event) => seek(Number(event.target.value)) }),
                h("div", { className: "dtc-timeline-limits" },
                    h("time", null, studioTime.format(events[0].ts)), h("time", null, studioTime.format(events[last].ts))),
                h("ol", { className: "dtc-timeline-events", start: firstVisible + 1 }, list.map((event, offset) => {
                    const position = firstVisible + offset;
                    return h("li", { key: event.key }, h("button", {
                        type: "button", onClick: () => seek(position), "aria-current": position === index ? "step" : undefined,
                    }, h("time", { dateTime: new Date(event.ts).toISOString() }, studioTime.format(event.ts)),
                    h("span", { className: "dtc-kind" }, event.label),
                    h("strong", null, event.actor), h("span", { className: "dtc-timeline-text" }, event.text)));
                }))));
}

export { StudioTimeline, useStudioReplay };
