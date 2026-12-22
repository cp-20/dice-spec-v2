import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { checkSite } from './check-site.mjs';
import {
  describeAsset,
  fetchPreviousAsset,
  readWorkerAssets,
  retainClientAssets,
  retentionModuleName,
} from './retain-client-assets.mjs';

const cf = fileURLToPath(new URL('./bin/cf', import.meta.resolve('cf/package.json')));
const args = process.argv.slice(2);
const run = (command, capture = false) => {
  const result = spawnSync(process.execPath, command, {
    stdio: ['ignore', capture ? 'pipe' : 'inherit', capture ? 'pipe' : 'inherit'],
    encoding: 'utf8',
  });
  if (capture) {
    process.stdout.write(result.stdout ?? '');
    process.stderr.write(result.stderr ?? '');
  }
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`コマンドが失敗しました: ${command[0]} (${result.status})`);
  return capture ? result.stdout + result.stderr : '';
};

if (!args.includes('--prebuilt')) {
  const vite = fileURLToPath(new URL('./bin/vite.js', import.meta.resolve('vite/package.json')));
  run([vite, 'build']);
}

const token = process.env.CLOUDFLARE_API_TOKEN;
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
if (!token || !account) throw new Error('CLOUDFLARE_API_TOKEN と CLOUDFLARE_ACCOUNT_ID を設定してください。');
const apiUrl = process.env.CLOUDFLARE_API_BASE_URL ?? 'https://api.cloudflare.com/client/v4';
const api = async (path, body) => {
  const response = await fetch(`${apiUrl}/accounts/${account}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': `cf-cli/${JSON.parse(readFileSync(fileURLToPath(import.meta.resolve('cf/package.json')), 'utf8')).version}`,
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(60_000),
  });
  const result = await response.json();
  if (!response.ok || !result.success) {
    throw new Error(
      `Cloudflare API が失敗しました (${response.status}, ${result.errors?.map((error) => `${error.code}: ${String(error.message).replace(/https?:\/\/\S+|[A-Za-z0-9_./+=-]{24,}/g, '[伏せ字]')}`).join(';')})`,
    );
  }
  return result.result;
};

const { workerName, manifest } = await readWorkerAssets();
const liveDeployment = async () => (await api(`/workers/scripts/${workerName}/deployments`)).deployments[0];
const deployment = await liveDeployment();
const versions = deployment?.versions;
if (versions?.length !== 1 || versions[0].percentage !== 100) {
  throw new Error('シークレットの継承元には、トラフィックが100%の本番バージョンが必要です。');
}
const versionId = process.env.CLOUDFLARE_SECRETS_VERSION_ID ?? versions[0].version_id;
const version = await api(`/workers/workers/${workerName}/versions/${versionId}`);
const secrets = version.bindings.filter((binding) => binding.type === 'secret_text' || binding.type === 'secret_key');
if (secrets.length === 0) throw new Error('本番シークレットが見つからないため、デプロイを中止しました。');

const productionUrl = process.env.DEPLOY_PRODUCTION_URL ?? 'https://dicespec.app';
// 切り替え中に保存された前の版の画面は、キャッシュの期限の60秒が過ぎるまで返り続ける。
const timeoutMs = Number(process.env.DEPLOY_CHECK_TIMEOUT_MS ?? 180_000);
const deployVersion = (id, query = '') =>
  api(`/workers/scripts/${workerName}/deployments${query}`, {
    strategy: 'percentage',
    versions: [{ version_id: id, percentage: 100 }],
  });

const rollBack = async (failedId, retries = 2) => {
  try {
    if ((await liveDeployment()).versions.some(({ version_id: id }) => id !== failedId)) {
      throw new Error('公開中のバージョンが変わったため、切り戻しませんでした。');
    }
    // シークレットの変更を検出した場合など、force なしでは前のバージョンへ戻す操作が拒否されることがある。
    await deployVersion(versions[0].version_id, '?force=true');
  } catch (error) {
    if (retries === 0) throw error;
    await sleep(2_000);
    await rollBack(failedId, retries - 1);
  }
};

const promote = async (id, expected) => {
  let wasHealthy = true;
  await checkSite(productionUrl, { timeoutMs }).catch((error) => {
    wasHealthy = false;
    console.warn(`公開前の本番: ${error.message}`);
  });
  if ((await liveDeployment())?.id !== deployment.id) {
    throw new Error('本番デプロイが変更されたため、公開を中止しました。');
  }
  await deployVersion(id);
  try {
    await checkSite(productionUrl, { timeoutMs, expected });
  } catch (error) {
    console.error(`公開後の本番: ${error.message}`);
    // 公開前から確認できない本番は切り戻しても直らず、復旧のためのデプロイまで取り消してしまう。
    if (!wasHealthy) throw new Error('公開前から本番を確認できないため、切り戻しませんでした。', { cause: error });
    await rollBack(id);
    throw new Error(`本番を確認できないため、バージョン ${versions[0].version_id} へ戻しました。`, { cause: error });
  }
  console.log('公開後の本番の画面と API を確認しました。');
};

// アセットのアップロードを CLI に任せ、シークレットを検証するまで本番へ切り替えない。
// cf のアップロードログは stderr に出るため、両方の出力からバージョンを確認する。
const uploadOutput = run(
  [
    cf,
    'workers',
    'versions',
    'create',
    '--mode',
    'production',
    '--prebuilt',
    ...args.filter((arg) => !['--prebuilt', '--no-promote'].includes(arg)),
  ],
  true,
);
if (!args.includes('--dry-run')) {
  const stagedId = uploadOutput.match(/Version ID:\s*([a-f0-9-]{36})/)?.[1];
  if (!stagedId) throw new Error('アップロードしたバージョンを確認できません。');
  const staged = await api(`/workers/workers/${workerName}/versions/${stagedId}?include=modules`);
  const previous = await api(`/workers/workers/${workerName}/versions/${versions[0].version_id}?include=modules`);
  const retained = await retainClientAssets(previous, manifest);
  const assets = await api(`/workers/scripts/${workerName}/assets-upload-session`, { manifest: retained.manifest });
  // Cloudflare が再アップロードを要求した旧ファイルだけ、固定バージョンURLから取得する。
  for (const bucket of assets.buckets) {
    const form = new FormData();
    for (const assetHash of bucket) {
      const [path, expected] = Object.entries(retained.manifest).find(([, asset]) => asset.hash === assetHash) ?? [];
      if (!path || path in manifest) throw new Error('CLI でアップロードしたアセットと一致しません。');
      const { content, contentType } = await fetchPreviousAsset(previous, path);
      const actual = describeAsset(path, content);
      if (actual.hash !== expected.hash || actual.size !== expected.size) {
        throw new Error(`旧アセットの内容が一致しません: ${path}`);
      }
      form.append(
        assetHash,
        new Blob([content.toString('base64')], { type: contentType ?? 'application/octet-stream' }),
        assetHash,
      );
    }
    const response = await fetch(`${apiUrl}/accounts/${account}/workers/assets/upload?base64=true`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${assets.jwt}` },
      body: form,
    });
    const result = await response.json();
    if (!response.ok || !result.success)
      throw new Error(`旧アセットのアップロードに失敗しました (${response.status})。`);
    if (result.result.jwt) assets.jwt = result.result.jwt;
  }
  const uploaded = await api(`/workers/workers/${workerName}/versions?deploy=false`, {
    main_module: staged.main_module,
    modules: [...staged.modules.filter((module) => module.name !== retentionModuleName), retained.module],
    assets: { ...staged.assets, jwt: assets.jwt },
    compatibility_date: staged.compatibility_date,
    compatibility_flags: staged.compatibility_flags,
    cache_options: staged.cache_options,
    // 旧 API は latest 以外から継承できないため、新 API で稼働中の本番シークレットを指定する。
    bindings: [
      ...staged.bindings.filter((binding) => !['secret_text', 'secret_key'].includes(binding.type)),
      ...secrets.map(({ name }) => ({ name, type: 'inherit', version_id: versionId })),
    ],
  });
  if (
    secrets.some(
      (secret) => !uploaded.bindings.some((binding) => binding.name === secret.name && binding.type === secret.type),
    )
  ) {
    throw new Error('本番シークレットの継承を確認できないため、公開を中止しました。');
  }
  console.log(`本番シークレット${secrets.length}個の継承を確認しました。Version ID: ${uploaded.id}`);
  console.log(`旧クライアントアセット${retained.count}個を30日間保持します。`);
  const { urls } = await api(`/workers/workers/${workerName}/versions/${uploaded.id}`);
  if (!urls?.[0]) throw new Error('バージョンURLがなく、画面と API を確認できないため、公開を中止しました。');
  const expected = await checkSite(urls[0], { timeoutMs });
  console.log('新しいバージョンの画面と API を確認しました。');
  if (!args.includes('--no-promote')) await promote(uploaded.id, expected);
}
