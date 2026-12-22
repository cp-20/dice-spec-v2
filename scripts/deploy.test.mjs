import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

import { checkSite, pages } from './check-site.mjs';
import { retentionModuleName } from './retain-client-assets.mjs';

const oldId = '00000000-0000-4000-8000-000000000000';
const stagedId = '11111111-1111-4111-8111-111111111111';
const newId = '22222222-2222-4222-8222-222222222222';
const apiPath = '/api/stripe/deploy-check';
const script = '/_next/static/app.js';

const listen = async ({ onTestFinished }, handler) => {
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  onTestFinished(
    () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      }),
  );
  return `http://127.0.0.1:${server.address().port}`;
};

const listenSite = (context, versionId, intercept = () => false) =>
  listen(context, (request, response) => {
    if (intercept(request, response)) return;
    const id = versionId();
    if (request.url === apiPath) {
      response.writeHead(404).end('404 Not Found');
    } else if (request.url.startsWith('/_next/static/')) {
      response.writeHead(request.url === script ? 200 : 404).end();
    } else {
      const page = pages.find((path) => path === request.url);
      response.end(
        `<link rel="canonical" href="https://site.test${page}"/><script>SENTRY_RELEASE={id:"${id}"}</script><script src="${script}"></script>`,
      );
    }
  });

const respondWith = (status, url) => (request, response) => {
  if (request.url !== url) return false;
  response.writeHead(status).end('error');
  return true;
};

describe('画面と API の確認', () => {
  const options = { timeoutMs: 200, intervalMs: 10 };

  test('通信の切断と一時的なエラーからは再試行で復帰する', async (context) => {
    const seen = new Set();
    const origin = await listenSite(
      context,
      () => newId,
      (request, response) => {
        if (seen.has(request.url)) return false;
        seen.add(request.url);
        if (seen.size % 2) request.socket.destroy();
        else response.writeHead(503).end();
        return true;
      },
    );
    await expect(checkSite(origin, { timeoutMs: 5_000, intervalMs: 10 })).resolves.toHaveProperty('/dice', {
      release: newId,
      assets: [script],
    });
  });

  test.for([
    ['画面のエラー', '/dice', 500],
    ['API のエラー', apiPath, 500],
    ['API に届かない応答', apiPath, 200],
    ['配信されない JS', script, 404],
  ])('%s が続くと、対象のURLと応答を示して失敗する', async ([, url, status], context) => {
    const origin = await listenSite(context, () => newId, respondWith(status, url));
    await expect(checkSite(origin, options)).rejects.toThrow(`${origin}${url} を確認できません (HTTP ${status}`);
  });

  test('別の画面が返ると失敗する', async (context) => {
    const origin = await listenSite(
      context,
      () => newId,
      (request) => {
        if (request.url === '/dice') request.url = '/';
        return false;
      },
    );
    await expect(checkSite(origin, options)).rejects.toThrow('/dice を確認できません');
  });

  test('JSが同じでも前のバージョンの画面を見分け、切り替えが行き渡るまで待つ', async (context) => {
    const expected = await checkSite(await listenSite(context, () => newId), options);
    let requests = 0;
    const origin = await listenSite(context, () => ((requests += 1) > 20 ? newId : oldId));
    await expect(checkSite(origin, { expected, timeoutMs: 5_000, intervalMs: 10 })).resolves.toEqual(expected);
    await expect(checkSite(await listenSite(context, () => oldId), { ...options, expected })).rejects.toThrow(
      '別の Version',
    );
  });
});

/** 実際の cf と deploy.mjs を動かし、公開したバージョンの履歴を返す。 */
const deploy = async (context, { version, production, onDeploy = () => {} } = {}) => {
  const cwd = await mkdtemp(path.join(tmpdir(), 'deploy-'));
  context.onTestFinished(() => rm(cwd, { recursive: true, force: true }));
  const output = path.join(cwd, '.cloudflare/output/v1');
  const worker = path.join(output, 'workers/default');
  await mkdir(path.join(worker, 'bundle'), { recursive: true });
  await mkdir(path.join(worker, 'assets'));
  await writeFile(
    path.join(output, 'config.json'),
    JSON.stringify({ buildContext: { isPreview: false, mode: 'production' } }),
  );
  await writeFile(
    path.join(worker, 'worker.config.json'),
    JSON.stringify({
      name: 'sample',
      compatibilityDate: '2026-07-14',
      assets: {},
      env: { ASSETS: { type: 'assets' } },
      manifest: { type: 'complete', mainModule: 'index.js', modules: { 'index.js': { type: 'esm' } } },
    }),
  );
  await writeFile(path.join(worker, 'bundle/index.js'), 'export default {};');
  await writeFile(path.join(worker, 'assets/app.js'), '');

  const history = [oldId];
  const deployments = () => ({
    deployments: history
      .map((id, index) => ({ id: `deployment-${index}`, versions: [{ version_id: id, percentage: 100 }] }))
      .reverse(),
  });
  const versionUrl = await listenSite(context, () => newId, version);
  const productionUrl = await listenSite(context, () => history.at(-1), production?.(history));
  const bindings = [{ type: 'secret_text', name: 'STRIPE_SECRET_KEY' }];
  const retention = Buffer.from(JSON.stringify({ current: {}, retained: {} })).toString('base64');
  const results = {
    'GET workers/services/sample': () => ({ default_environment: { script: { last_deployed_from: 'wrangler' } } }),
    'GET workers/scripts/sample/settings': () => ({ bindings: [] }),
    'GET workers/scripts/sample/deployments': deployments,
    'POST workers/scripts/sample/assets-upload-session': () => ({ jwt: 'jwt', buckets: [] }),
    'POST workers/scripts/sample/versions': () => ({ id: stagedId, startup_time_ms: 1, resources: {}, metadata: {} }),
    [`GET workers/workers/sample/versions/${stagedId}`]: () => ({ modules: [], bindings: [], assets: {} }),
    [`GET workers/workers/sample/versions/${oldId}`]: () => ({
      bindings,
      modules: [{ name: retentionModuleName, content_base64: retention }],
    }),
    'POST workers/workers/sample/versions': () => ({ id: newId, bindings }),
    [`GET workers/workers/sample/versions/${newId}`]: () => ({ id: newId, bindings, urls: [versionUrl] }),
    'POST workers/scripts/sample/deployments': (body, query) => {
      const [{ version_id: id }] = JSON.parse(body).versions;
      if (history.includes(id) && query.get('force') !== 'true') return undefined;
      history.push(id);
      onDeploy(history);
      return deployments();
    },
  };
  const unexpected = [];
  const apiOrigin = await listen(context, async (request, response) => {
    const chunks = await request.toArray();
    const url = new URL(request.url, 'http://api.test');
    const route = `${request.method} ${url.pathname.replace('/accounts/account/', '')}`;
    if (!results[route]) unexpected.push(route);
    const result = results[route]?.(Buffer.concat(chunks).toString('utf8'), url.searchParams);
    response.writeHead(result ? 200 : 400, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ success: Boolean(result), errors: [], messages: [], result }));
  });

  const child = spawn(process.execPath, [fileURLToPath(new URL('./deploy.mjs', import.meta.url)), '--prebuilt'], {
    cwd,
    env: {
      PATH: process.env.PATH,
      HOME: cwd,
      CI: 'true',
      CLOUDFLARE_API_BASE_URL: apiOrigin,
      CLOUDFLARE_API_TOKEN: 'token',
      CLOUDFLARE_ACCOUNT_ID: 'account',
      DEPLOY_PRODUCTION_URL: productionUrl,
      DEPLOY_CHECK_TIMEOUT_MS: '1000',
    },
  });
  let log = '';
  child.stdout.on('data', (data) => (log += data));
  child.stderr.on('data', (data) => (log += data));
  const code = await new Promise((resolve) => child.once('close', resolve));
  expect(unexpected, log).toEqual([]);
  return { code, history, log };
};

const failAfterSwitch = (history) => (request, response) =>
  history.at(-1) === newId && respondWith(500, apiPath)(request, response);

describe.concurrent('デプロイ', { timeout: 60_000 }, () => {
  test('新しいバージョンと公開後の本番を確認できると、公開したまま成功する', async (context) => {
    const { code, history, log } = await deploy(context);
    expect(code, log).toBe(0);
    expect(history).toEqual([oldId, newId]);
  });

  test('新しいバージョンを確認できないと、公開せずに失敗する', async (context) => {
    const { code, history, log } = await deploy(context, { version: respondWith(500, '/dice') });
    expect(code).toBe(1);
    expect(log).toContain('/dice を確認できません (HTTP 500');
    expect(history).toEqual([oldId]);
  });

  test('公開後の本番を確認できないと、直前のバージョンへ戻して失敗する', async (context) => {
    const { code, history, log } = await deploy(context, { production: failAfterSwitch });
    expect(code).toBe(1);
    expect(log).toContain(`バージョン ${oldId} へ戻しました`);
    expect(history).toEqual([oldId, newId, oldId]);
  });

  test('公開前から本番を確認できないときは、復旧のデプロイを取り消さずに失敗する', async (context) => {
    const { code, history, log } = await deploy(context, { production: () => respondWith(500, '/dice') });
    expect(code).toBe(1);
    expect(log).toContain('公開前から本番を確認できない');
    expect(history).toEqual([oldId, newId]);
  });

  test('確認中に別のバージョンが公開されると、それを取り消さずに失敗する', async (context) => {
    const otherId = '33333333-3333-4333-8333-333333333333';
    const { code, history, log } = await deploy(context, { onDeploy: (versions) => versions.push(otherId) });
    expect(code).toBe(1);
    expect(log).toContain('公開中のバージョンが変わった');
    expect(history).toEqual([oldId, newId, otherId]);
  });
});
