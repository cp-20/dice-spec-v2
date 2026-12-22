import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { expect, test } from 'vitest';

import { e2eFirebaseEnv } from '../src/test/firebaseConfig.ts';

test('クライアントに埋め込む必須の値が欠けると、変数名を示してビルドが失敗する', { timeout: 60_000 }, () => {
  const { status, stderr } = spawnSync(
    process.execPath,
    [fileURLToPath(new URL('./bin/vite.js', import.meta.resolve('vite/package.json'))), 'build'],
    {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        ...e2eFirebaseEnv,
        NEXT_PUBLIC_GOOGLE_ANALYTICS_ID: 'G-TEST',
        // 空文字は .env の値で補われない。
        NEXT_PUBLIC_DISCORD_WEBHOOK_URL: '',
      },
    },
  );
  expect(stderr).toContain('NEXT_PUBLIC_DISCORD_WEBHOOK_URL');
  expect(status).toBe(1);
});
