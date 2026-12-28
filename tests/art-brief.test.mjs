import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { catalog, compose } from '../scripts/art-brief.mjs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

test('every registered game has a brief and all referenced examples and source files exist', () => {
  const games = [...read('src/platform/registry.ts').matchAll(/^    id: '([a-z0-9-]+)',/gm)];
  assert.ok(games.length);
  for (const [, game] of games) assert.ok(catalog.game.has(game), game);
  for (const game of catalog.game.keys()) {
    for (const topic of catalog.topic.keys()) {
      const brief = compose([game, topic]);
      assert.match(brief, /共同工作方法/);
      assert.ok(brief.includes(catalog.topic.get(topic).title));
      for (const [, path] of brief.matchAll(/`(src\/[^`]+)`/g)) {
        assert.ok(existsSync(new URL(path, root)), path);
      }
      for (const [, path] of brief.matchAll(/\]\((docs\/[^)]+)\)/g)) {
        assert.ok(existsSync(new URL(path, root)), path);
      }
    }
  }
});

test('agent entry points and example commands stay usable', () => {
  for (const path of ['GEMINI.md', 'CLAUDE.md', '.github/copilot-instructions.md', '.cursor/rules/game-art.mdc']) {
    assert.match(read(path), /AGENTS\.md/);
  }
  assert.match(read('AGENTS.md'), /docs\/art-direction\/README\.md/);
  for (const [, args] of read('docs/art-direction/README.md').matchAll(/^node scripts\/art-brief\.mjs (.+)$/gm)) {
    const [keys, task] = args.split(' --task ');
    assert.ok(compose([...keys.split(' '), ...(task ? ['--task', JSON.parse(task)] : [])]).length);
  }
});

test('selected topics are unique, isolated and accept Unicode tasks', () => {
  const text = compose(['starlight-guard', 'hud', 'map', 'hud', '--task', '显示泊位 · 保留焦点']);
  assert.ok(text.includes('显示泊位 · 保留焦点'));
  assert.equal(text.split('## ' + catalog.topic.get('hud').title).length, 2);
  assert.ok(!text.includes(catalog.topic.get('weapon').body));
  assert.ok(!text.includes('](../'));
  assert.throws(() => compose(['generic', 'bogus']));
  assert.throws(() => compose(['generic', 'model', '--task']));
});

test('CLI runs outside repository root and rejects incomplete requests without emitting a brief', () => {
  const run = (...args) =>
    spawnSync(process.execPath, [fileURLToPath(new URL('scripts/art-brief.mjs', root)), ...args], {
      cwd: new URL('./', import.meta.url),
      encoding: 'utf8',
    });
  assert.match(run('--list').stdout, /starlight-guard/);
  assert.match(run('generic', 'ui').stdout, /菜单/);
  const bad = run('unknown', 'ui');
  assert.equal(bad.status, 1);
  assert.equal(bad.stdout, '');
});
