// 展示模型路由与思考档选项，向上反馈选择。
import { h } from "../runtime.js";

function ModelPicker({ catalog, model, provider, reasoningEffort, onChange, disabled }) {
    var groups = catalog.groups ?? [];
    var selectedRoute = null;
    var options = [h("option", { key: "default", value: "" }, "默认（跟随队长）")];
    for (var group of groups) {
        var groupOptions = [];
        for (var candidate of group.models ?? []) {
            var key = `${group.id}|${candidate.id}`;
            groupOptions.push(h("option", { key, value: key }, candidate.name ?? candidate.id));
            if (model !== "" && candidate.id === model && (provider === "" || provider === undefined || provider === group.id))
                selectedRoute = { provider: group.id, model: candidate };
        }
        if (groupOptions.length > 0)
            options.push(h("optgroup", { key: group.id, label: group.name ?? group.id }, groupOptions));
    }
    var selectValue = model === "" || model === undefined || model === null
        ? ""
        : selectedRoute !== null
            ? `${selectedRoute.provider}|${selectedRoute.model.id}`
            : `__missing|${model}`;
    var efforts = selectedRoute?.model?.reasoning?.efforts ?? [];
    var effortOptions = [h("option", { key: "auto", value: "" }, "思考档：默认")];
    for (var effort of efforts)
        effortOptions.push(h("option", { key: effort.id, value: effort.id }, `思考档：${effort.name ?? effort.id}`));
    var handleModel = (event) => {
        var value = event.target.value;
        if (value === "") {
            onChange({ model: "", provider: "", reasoningEffort: "" });
            return;
        }
        var separator = value.indexOf("|");
        var nextProvider = value.slice(0, separator);
        var nextModel = value.slice(separator + 1);
        if (nextProvider === "__missing")
            nextProvider = provider ?? "";
        onChange({ model: nextModel, provider: nextProvider, reasoningEffort: "" });
    };
    return [
        h("div", { className: "dtc-detail-row", key: "model" },
            h("span", null, "模型"),
            h("select", { value: selectValue, onChange: handleModel, disabled: disabled || groups.length === 0 },
                selectValue === `__missing|${model}` && model !== ""
                    ? h("option", { key: "missing", value: selectValue }, `${model}（清单外）`)
                    : null,
                options)),
        h("div", { className: "dtc-detail-row", key: "effort" },
            h("select", {
                value: reasoningEffort ?? "",
                disabled: disabled || efforts.length === 0 || selectValue === "",
                onChange: (event) => onChange({ model, provider, reasoningEffort: event.target.value }),
            }, effortOptions)),
    ];
}

export { ModelPicker };
