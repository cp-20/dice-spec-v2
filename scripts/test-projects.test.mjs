import { globSync, readFileSync } from 'node:fs';

import { expect, test } from 'vitest';

import { suites } from '../vitest.projects.ts';

test('各テストファイルは仕様検索と実行に使うプロジェクトのちょうど1つに属する', () => {
  const files = globSync('{src,scripts,firebase}/**/*.test.{js,mjs,ts,tsx}');
  const selected = Object.values(suites).flatMap(({ include, exclude }) => globSync(include, { exclude }));
  expect(selected.sort()).toEqual(files.sort());
});

test('Firebaseの各テスト環境は管理用とログ出力を含めて別々のポートで起動できる', () => {
  const configs = ['firebase.json', 'firebase-integration.json', 'firebase-e2e.json', 'firebase-stripe-e2e.json'];
  const ports = configs.flatMap((name) => {
    const { auth, firestore, storage, hub, logging } = JSON.parse(readFileSync('firebase/' + name, 'utf8')).emulators;
    return [
      firestore.port,
      firestore.websocketPort,
      storage.port,
      hub?.port,
      logging?.port,
      ...(auth ? [auth.port] : []),
    ];
  });
  expect(ports).not.toContain(undefined);
  expect(new Set(ports).size).toBe(ports.length);
});
