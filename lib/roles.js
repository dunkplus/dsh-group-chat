/**
 * dev-team-chat 角色库：加载插件目录 roles/*.md 的角色人设，并提供中文别名解析。
 *
 * 每个 role md 的首行 `# <角色名>` 作为标题，其余正文作为该角色的人设文本。
 * 未知名的角色不会硬失败：落回通用协作者人设（角色名原样进 persona）。
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROLES_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'roles');

/** 角色文件名（去 .md）→ 别名表。文件名即规范 role id。 */
const ROLE_ALIASES = {
    'frontend': ['前端', '前端开发', '前端工程师', 'fe'],
    'backend': ['后端', '后端开发', '后端工程师', 'be'],
    'qa': ['测试', '测试工程师', 'qa', 'qa工程师'],
    'auditor': ['审计', '代码审计', '安全审计', '审计员', 'auditor'],
    'docs-writer': ['文档', '文档工程师', '技术文档', 'docs'],
    'ui-ux': ['设计', 'ui', 'ux', 'ui/ux', '设计师', 'ui设计师'],
    'dba': ['dba', '数据库', '数据库工程师'],
    'devops': ['运维', 'devops', 'sre'],
    'architect': ['架构师', '架构', 'architect'],
};

/** 列出内置角色 id（按文件名，排除 README）。 */
export function listRoleIds() {
    let entries;
    try {
        entries = readdirSync(ROLES_DIR);
    }
    catch {
        return [];
    }
    return entries
        .filter(name => name.endsWith('.md') && name !== 'README.md')
        .map(name => name.slice(0, -3))
        .sort();
}

/** 解析一个角色文件为 { id, title, persona }；缺失返回 undefined。 */
export function readRole(roleId) {
    const file = join(ROLES_DIR, `${roleId}.md`);
    let raw;
    try {
        raw = readFileSync(file, 'utf8');
    }
    catch {
        return undefined;
    }
    const normalized = raw.replace(/\r\n/g, '\n').trim();
    if (normalized === '')
        return undefined;
    const lines = normalized.split('\n');
    const title = lines[0].startsWith('# ')
        ? lines[0].slice(2).trim()
        : roleId;
    const persona = (lines[0].startsWith('# ') ? lines.slice(1) : lines).join('\n').trim();
    return { id: roleId, title, persona };
}

/**
 * 把用户/leader 给出的角色请求解析为角色资产。
 * 命中顺序：精确 role id → 别名表 → 通用兜底（永不抛错）。
 */
export function resolveRole(requested) {
    const raw = String(requested ?? '').trim();
    const lowered = raw.toLowerCase();
    if (raw !== '') {
        const direct = readRole(raw);
        if (direct !== undefined)
            return direct;
        const directLower = readRole(lowered);
        if (directLower !== undefined)
            return directLower;
        for (const [roleId, aliases] of Object.entries(ROLE_ALIASES)) {
            if (aliases.includes(lowered) || roleId === lowered)
                return readRole(roleId) ?? genericRole(raw);
        }
    }
    return genericRole(raw === '' ? '协作者' : raw);
}

/** 通用兜底角色：没有专属人设，只给协作纪律。 */
function genericRole(name) {
    return {
        id: 'generic',
        title: name,
        persona: [
            `你的角色：${name}（本插件没有这个角色的专属人设，按通用的工程协作纪律工作）。`,
            '- 在你擅长的范围内高质量完成任务；超出范围的部分在汇报里写清楚。',
            '- 遵守工作区现有的编码规范与目录结构；不引入未经确认的新依赖。',
        ].join('\n'),
    };
}
