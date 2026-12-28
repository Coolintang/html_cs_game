// Compose the same project instructions for tools without automatic Markdown discovery.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const docs = new URL('../docs/art-direction/', import.meta.url);
const read = (file) => readFileSync(new URL(file, docs), 'utf8').replace(/\r\n/g, '\n');
const guide = read('README.md');
const workflow = guide.match(/^## 共同工作方法\n[\s\S]*?(?=^## 项目维护$)/m)?.[0].trim();
if (!workflow) throw new Error('美术指导缺少共同工作方法或项目维护章节');

export const catalog = { game: new Map(), topic: new Map() };
for (const section of read('catalog.md').split(/^## /m).slice(1)) {
  const header = section.slice(0, section.indexOf('\n'));
  const fields = header.match(/^(game|topic) ([a-z0-9-]+) \| (.+)$/);
  if (!fields) throw new Error('章节标题格式错误 ' + header);
  const [, type, key, title] = fields;
  if (catalog[type].has(key)) throw new Error('重复代号 ' + key);
  const body = section.slice(header.length).trim().replaceAll('](../', '](docs/');
  if (!body) throw new Error('缺少正文 ' + key);
  catalog[type].set(key, { title, body });
}

function help() {
  const list = (entries) => [...entries].map(([key, item]) => '  ' + key + '  ' + item.title).join('\n');
  return [
    'node scripts/art-brief.mjs <项目> <专题...> [--task "目标与范围"]',
    '例子  node scripts/art-brief.mjs saltline-cs map lighting --task "改善路口识别"',
    '项目',
    list(catalog.game),
    '专题',
    list(catalog.topic),
  ].join('\n');
}

export function compose(args) {
  if (args.length === 1 && ['--help', '--list', '-h'].includes(args[0])) return help();
  const flag = args.indexOf('--task');
  const task = flag < 0 ? '' : args[flag + 1]?.trim();
  if (flag >= 0 && (!task || flag !== args.length - 2)) throw new Error('--task 后面需要一段完整的任务描述');
  const [game, ...topics] = flag < 0 ? args : args.slice(0, flag);
  const project = catalog.game.get(game);
  if (!project || !topics.length) throw new Error('请选择一个已有项目和至少一个专题');
  const sections = [...new Set(topics)].map((key) => {
    const item = catalog.topic.get(key);
    if (!item) throw new Error('未知专题 ' + key);
    return '## ' + item.title + '\n\n' + item.body;
  });
  const context =
    game === 'generic'
      ? ''
      : '仓库为 https://github.com/Coolintang/html_cs_game 。路径相对于仓库根目录。先读取当前版本，历史案例供比较。';
  return [
    '# 游戏美术任务书 · ' + project.title,
    task || '按用户提供的具体任务和授权范围执行以下指导。',
    context,
    '## 项目风格与检查入口\n\n' + project.body,
    ...sections,
    workflow,
  ]
    .filter(Boolean)
    .join('\n\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log(compose(process.argv.slice(2)));
  } catch (error) {
    console.error(error.message + '\n' + help());
    process.exitCode = 1;
  }
}
