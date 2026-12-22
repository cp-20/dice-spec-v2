import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { expect, onTestFinished, test } from 'vitest';

import { planForFiles, planForPush } from './ci-plan.mjs';

const all = { static: true, app: true, rules: true };
const documents = { static: true, app: false, rules: false };
const app = { static: true, app: true, rules: false };

test.each([
  [['docs/testing.md', 'AGENTS.md', '.agents/skills/exploratory-testing/SKILL.md'], documents],
  // 記事の本文は画面に表示されるため、文書ではなくアプリとして扱う。
  [['src/app/blogs/[category]/[slug]/_contents/stats-for-trpg/1-intro/index.mdx'], app],
  [['docs/testing.md', 'src/app/layout.tsx'], app],
  [['scripts/deploy.mjs'], app],
  [['firebase/firestore.rules'], all],
  [['pnpm-lock.yaml'], all],
  [['.github/workflows/ci.yml'], all],
  [[], all],
])('PRの変更ファイルが %j のときに実行するテストを選ぶ', (files, expected) => {
  expect(planForFiles(files)).toEqual(expected);
});

const github = async (routes) => {
  const server = createServer(({ url }, response) => {
    const body = routes[url.replace('/repos/owner/app/', '')];
    response.writeHead(body ? 200 : 404).end(JSON.stringify(body ?? {}));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  onTestFinished(() => new Promise((resolve) => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
};
const commit = (tree) => ({ commit: { tree: { sha: tree } } });
const runsOf = (sha) => `actions/workflows/ci.yml/runs?event=pull_request&status=success&head_sha=${sha}`;
const pull = { head: { sha: 'head' }, merged_at: '2026-01-01T00:00:00Z' };
const verified = {
  'commits/main': commit('same'),
  'commits/main/pulls': [pull],
  'commits/head': commit('same'),
  [runsOf('head')]: { total_count: 1 },
};
const push = async (routes) =>
  planForPush({ apiUrl: await github(routes), repository: 'owner/app', sha: 'main', token: 'dummy' });

test('mainの内容がCIに成功したPRと同じなら再実行しない', async () => {
  expect(await push(verified)).toEqual({ static: false, app: false, rules: false });
});

test.each([
  ['対応するPRがない (非公開forkからのマージ)', { 'commits/main/pulls': [] }],
  ['PRがマージされていない', { 'commits/main/pulls': [{ ...pull, merged_at: null }] }],
  ['マージ後の内容がPRと異なる', { 'commits/head': commit('other') }],
  ['PRのCIが成功していない', { [runsOf('head')]: { total_count: 0 } }],
])('%s mainへのpushではすべて実行する', async (_, routes) => {
  expect(await push({ ...verified, ...routes })).toEqual(all);
});

test('GitHub APIに接続できないときは、警告を残してすべて実行する', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'ci-plan-'));
  onTestFinished(() => rmSync(directory, { recursive: true }));
  const output = path.join(directory, 'output');
  const result = spawnSync(process.execPath, ['scripts/ci-plan.mjs'], {
    encoding: 'utf8',
    env: {
      ...process.env,
      GITHUB_EVENT_NAME: 'push',
      GITHUB_API_URL: 'http://127.0.0.1:1',
      GITHUB_REPOSITORY: 'owner/app',
      GITHUB_SHA: 'main',
      GITHUB_TOKEN: 'dummy',
      GITHUB_OUTPUT: output,
    },
  });
  expect(result.status).toBe(0);
  expect(result.stdout).toContain('::warning::');
  expect(readFileSync(output, 'utf8')).toBe('static=true\napp=true\nrules=true\n');
});
