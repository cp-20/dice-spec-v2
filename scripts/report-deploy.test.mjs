import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { expect, onTestFinished, test } from 'vitest';

import { reportDeploy } from './report-deploy.mjs';

const sha = '1111111111111111111111111111111111111111';
const buildUrl = 'https://dash.test/builds/1';
const title = '本番デプロイが失敗しています';
const bot = 'github-actions[bot]';

const build = (conclusion) => ({
  name: 'Workers Builds: dice-spec-v2',
  status: conclusion ? 'completed' : 'in_progress',
  conclusion: conclusion ?? null,
  details_url: buildUrl,
});
const openIssue = (creator = bot) => ({ number: 1, title, creator, state: 'open', assignees: ['owner'], comments: [] });

// 要求のたびに responses を1つずつ進め、最後の内容を返し続ける。
const github = async ({ builds = [undefined], main = ['identical'], issues = [], failures = [] }) => {
  const next = (responses) => (responses.length > 1 ? responses.shift() : responses[0]);
  const app = new Hono();
  app.use(async (c, proceed) => {
    if (c.req.header('authorization') !== 'Bearer token') return c.json({}, 401);
    if (failures[0] === c.req.method) {
      failures.shift();
      return c.json({}, 502);
    }
    await proceed();
  });
  const repo = app.basePath('/repos/owner/app');
  repo.get(`/compare/${sha}...main`, (c) => c.json({ status: next(main) }));
  repo.get(`/commits/${sha}/check-runs`, (c) => {
    const run = next(builds);
    return c.json({ check_runs: run && run.name === c.req.query('check_name') ? [run] : [] });
  });
  repo.get('/issues', (c) =>
    c.json(
      issues.filter(
        ({ state, creator }) => state === c.req.query('state') && [undefined, creator].includes(c.req.query('creator')),
      ),
    ),
  );
  repo.post('/issues', async (c) => {
    const issue = { number: issues.length + 1, creator: bot, state: 'open', comments: [], ...(await c.req.json()) };
    issues.push(issue);
    return c.json(issue, 201);
  });
  repo.post('/issues/:number/comments', async (c) => {
    const { body } = await c.req.json();
    issues.find(({ number }) => number === Number(c.req.param('number'))).comments.push(body);
    return c.json({}, 201);
  });
  repo.patch('/issues/:number', async (c) => {
    const issue = issues.find(({ number }) => number === Number(c.req.param('number')));
    return c.json(Object.assign(issue, await c.req.json()));
  });

  const server = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1' });
  await once(server, 'listening');
  onTestFinished(() => new Promise((resolve) => server.close(resolve)));
  return { apiUrl: `http://127.0.0.1:${server.address().port}`, issues };
};

const report = async (state, options) => {
  const { apiUrl, issues } = await github(state);
  await reportDeploy({
    apiUrl,
    serverUrl: 'https://github.test',
    repository: 'owner/app',
    sha,
    token: 'token',
    timeoutMs: 10_000,
    intervalMs: 5,
    ...options,
  });
  return issues;
};

test.each(['failure', 'timed_out', 'action_required'])(
  'ビルドが %s で終わると、コミットとビルドのリンクを書いた issue を所有者に割り当てる',
  async (conclusion) => {
    const issues = await report({ builds: [undefined, build(), build(conclusion)] });
    expect(issues).toMatchObject([{ title, state: 'open', assignees: ['owner'], comments: [] }]);
    expect(issues[0].body).toContain('本番デプロイが失敗しました。');
    expect(issues[0].body).toContain(sha);
    expect(issues[0].body).toContain(buildUrl);
    expect(issues[0].body).toContain('https://github.test/owner/app/blob/main/docs/workflow.md');
  },
);

test.each([
  ['始まらない', undefined, `https://github.test/owner/app/commit/${sha}/checks`],
  ['終わらない', build(), buildUrl],
])('ビルドが期限までに%sと、確認できないことを issue で知らせる', async (_, pending, url) => {
  const issues = await report({ builds: [pending] }, { timeoutMs: 0 });
  expect(issues).toHaveLength(1);
  expect(issues[0].body).toContain('待っても確認できません');
  expect(issues[0].body).toContain(url);
});

test('失敗が続くと、開いている issue に追記する', async () => {
  const issues = await report({ builds: [build('failure')], issues: [openIssue()] });
  expect(issues).toHaveLength(1);
  expect(issues[0].comments).toEqual([expect.stringContaining(sha)]);
});

test('成功すると、開いている issue を閉じる', async () => {
  const issues = await report({ builds: [build(), build('success')], issues: [openIssue()] });
  expect(issues).toMatchObject([{ state: 'closed', comments: [] }]);
});

test('ほかの人が作った同じ題の issue は使わない', async () => {
  const other = openIssue('someone');
  expect(await report({ builds: [build('failure')], issues: [other] })).toMatchObject([
    { creator: 'someone', comments: [] },
    { creator: bot, assignees: ['owner'] },
  ]);
  expect(await report({ builds: [build('success')], issues: [other] })).toMatchObject([{ state: 'open' }]);
});

test.each(['skipped', 'cancelled'])('ビルドが %s のときは、知らせも閉じもしない', async (conclusion) => {
  expect(await report({ builds: [build(conclusion)], issues: [openIssue()] })).toEqual([openIssue()]);
});

test.each([
  ['結果が残らない', undefined],
  ['失敗した', build('failure')],
])('後のコミットが main に入ると、%sビルドを知らせずに終わる', async (_, superseded) => {
  for (const main of ['ahead', 'diverged']) {
    expect(await report({ builds: [undefined, superseded], main: ['identical', main] })).toEqual([]);
  }
});

test('main の反映が遅れて古いコミットに見えても、結果を待つ', async () => {
  expect(await report({ builds: [build('failure')], main: ['behind'] })).toHaveLength(1);
});

test('GitHub APIの一時的なエラーでは、待ち続けて知らせる', async () => {
  const issues = await report({ builds: [build('failure')], failures: ['GET', 'GET', 'POST'] });
  expect(issues).toHaveLength(1);
});

test('期限までに issue を作れないと、ジョブを失敗させる', async () => {
  await expect(report({ builds: [build('failure')], failures: ['POST'] }, { timeoutMs: 0 })).rejects.toThrow(
    'POST issues (502)',
  );
});

test('Actionsの環境変数から対象のコミットを決める', async () => {
  const { apiUrl, issues } = await github({ builds: [build('failure')] });
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [fileURLToPath(new URL('./report-deploy.mjs', import.meta.url))],
    {
      env: {
        GITHUB_API_URL: apiUrl,
        GITHUB_SERVER_URL: 'https://github.test',
        GITHUB_REPOSITORY: 'owner/app',
        GITHUB_SHA: sha,
        GITHUB_TOKEN: 'token',
      },
    },
  );
  expect(stdout).toContain('issue で知らせました (failure)。');
  expect(issues).toHaveLength(1);
});
