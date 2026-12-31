// 按固定依赖顺序组装客户端源码，生成 DSH 宿主加载的单文件包。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceDir = resolve(root, 'src/client');
const moduleOrder = [
    'runtime.js',
    'constants.js',
    'viewStyles.js',
    'styles.js',
    'api.js',
    'utils.js',
    'appearance.js',
    'chatModel.js',
    'studioModel.js',
    'boardModel.js',
    'recapModel.js',
    'celebrationModel.js',
    'celebration.js',
    'relayModel.js',
    'panelModel.js',
    'components/PullSessionModal.js',
    'hooks.js',
    'panelActivity.js',
    'teamInteractions.js',
    'components/ModelPicker.js',
    'components/RoleAvatar.js',
    'components/MemberDetail.js',
    'components/CommandDeck.js',
    'components/ChatFilters.js',
    'components/ChatComposer.js',
    'components/WorkStrip.js',
    'components/PanelOverlay.js',
    'components/PanelActionDialog.js',
    'components/FilePreviewDrawer.js',
    'components/ReviewActions.js',
    'components/ChatMessage.js',
    'components/PendingReviewStack.js',
    'components/ChatStream.js',
    'components/TeamViewTabs.js',
    'components/StudioTimeline.js',
    'components/LiveStudio.js',
    'components/RelayFlow.js',
    'components/TaskBoard.js',
    'components/TeamRecap.js',
    'components/TeamChatPanel.js',
    'entry.js',
];

// 只转换约定的文件头单行导入、文件末尾具名导出。
// 所有实现共享 factory 作用域；不支持别名或通用 ESM 转译。
function readModule(file, assembled) {
    const path = resolve(sourceDir, file);
    const [roleComment, ...lines] = readFileSync(path, 'utf8').trimEnd().split(/\r?\n/u);
    if (!roleComment.startsWith('// ')) {
        throw new Error(`${file}: 首行应为职责注释`);
    }

    const hostBindings = [];
    let start = 0;
    for (; start < lines.length; start += 1) {
        const line = lines[start];
        if (line === '') continue;
        if (!line.startsWith('import ')) break;
        if (file === 'runtime.js' && line === 'import React from "react";') {
            hostBindings.push('var React = require("react");');
            continue;
        }
        const dependency = /^import \{ [\w$, ]+ \} from "(\.\.?\/[^"\n]+)";$/u.exec(line);
        if (dependency === null || !assembled.has(resolve(dirname(path), dependency[1]))) {
            throw new Error(`${file}: 导入格式不受支持或依赖未在前面组装：${line}`);
        }
    }

    let end = lines.length - 1;
    const hostExports = [];
    if (file === 'entry.js') {
        const inject = /^export const inject = (.+);$/u.exec(lines[end]);
        if (inject === null || lines[end - 1] !== 'export { apply };') {
            throw new Error(`${file}: 缺少 apply 或 inject 入口导出`);
        }
        end -= 1;
        hostExports.push('exports.apply = apply;', `exports.inject = ${inject[1]};`);
    } else if (!/^export \{ [\w$, ]+ \};$/u.test(lines[end])) {
        throw new Error(`${file}: 末行应为具名导出`);
    }

    assembled.add(path);
    const body = lines.slice(start, end).join('\n').trimEnd();
    return [roleComment, ...hostBindings, body, ...hostExports].join('\n');
}

const assembled = new Set();
// 保留源码缩进，避免改写多行字符串的内容。
const body = moduleOrder.map((file) => readModule(file, assembled)).join('\n\n');
const bundle = [
    '// 自动生成：请编辑 src/client/，再运行 npm run build:client。',
    'window.__ModuleLoader__.load({',
    '    id: "@dunkplus/dsh-dev-team-chat",',
    '    factory: (require) => {',
    '        var module = { exports: {} };',
    '        var exports = module.exports;',
    '',
    body,
    '',
    '        return module.exports;',
    '    },',
    '});',
    `// rev-bust ${new Date().toISOString()}`,
    '',
].join('\n');

writeFileSync(resolve(root, 'lib/client.js'), bundle, 'utf8');
