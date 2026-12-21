import { expect, test } from '@playwright/test';

import { describeAsset, readWorkerAssets } from '../scripts/retain-client-assets.mjs';

test('配信対象には本番ビルドのJSと公開ファイルが入り、配信設定は含まれない', async ({ request }) => {
  const { workerName, manifest } = await readWorkerAssets();
  expect(workerName).toBeTruthy();
  expect(Object.keys(manifest)).toContainEqual(expect.stringMatching(/^\/_next\/static\/chunks\/.+\.js$/));
  expect(manifest).not.toHaveProperty('/_headers');
  const icon = await request.get('/icon.svg');
  expect(icon.status()).toBe(200);
  expect(manifest['/icon.svg']).toEqual(describeAsset('/icon.svg', await icon.body()));
});
