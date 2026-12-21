import { readFile } from 'node:fs/promises';

import { expect, test } from '@playwright/test';

import { describeAsset, readWorkerAssets } from '../scripts/retain-client-assets.mjs';

test('配信対象には本番ビルドのJSと公開ファイルが入り、配信設定は含まれない', async ({ request }) => {
  const { workerName, manifest } = await readWorkerAssets();
  expect(workerName).toBeTruthy();
  expect(Object.keys(manifest)).toContainEqual(expect.stringMatching(/^\/_next\/static\/chunks\/.+\.js$/));
  expect(manifest).not.toHaveProperty('/_headers');
  const icon = await request.get('/icon.svg');
  expect(icon.status()).toBe(200);
  expect(await icon.body()).toEqual(await readFile('src/shared/assets/icon.svg'));
  expect(manifest['/icon.svg']).toEqual(describeAsset('/icon.svg', await icon.body()));
});

test('画像配信は512pxのPNGを指定幅のWebPに変換する', async ({ page, request }) => {
  const response = await request.get('/_next/image?url=%2Ficon-512.png&w=128&q=75', {
    headers: { Accept: 'image/webp' },
  });
  expect(response.headers()['content-type']).toBe('image/webp');
  const size = await page.evaluate(
    async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    },
    'data:image/webp;base64,' + (await response.body()).toString('base64'),
  );
  expect(size).toEqual([128, 128]);
});
