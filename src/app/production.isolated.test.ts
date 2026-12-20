import { deleteApp } from 'firebase/app';
import { ref } from 'firebase/storage';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { firebaseTestEnv } from '@/test/firebaseConfig';

// 本番の環境判定はこのワーカー内の初回読み込み時だけ行う。接続設定はダミーのプロジェクトに限定する。
const previous = process.env;
afterAll(() => {
  process.env = previous;
});
process.env = {
  ...previous,
  ...firebaseTestEnv('demo-dice-production-config'),
  NODE_ENV: 'production',
  NEXT_PUBLIC_FIREBASE_USE_EMULATORS: 'false',
  NEXT_PUBLIC_GOOGLE_ANALYTICS_ID: 'G-TEST',
};
const { testEnv, buildEnv } = await import('@/shared/lib/env');
const mode = buildEnv.nodeEnv;

// 環境の判定後は、Vitestが変換したJSXと同じ開発用のReactランタイムを使う。
process.env = { ...process.env, NODE_ENV: previous.NODE_ENV };
const { default: RootLayout } = await import('./layout');
const { getFirebaseAuth } = await import('@/shared/lib/firebase/auth');
const { getFirebaseFirestore } = await import('@/shared/lib/firebase/firestore');
const { getFirebaseStorage } = await import('@/shared/lib/firebase/storage/client');

test('エミュレータを使わない本番ではテスト設定を公開せず、計測IDを指定してスクリプトを先読みする', () => {
  expect(mode).toBe('production');
  expect(testEnv).toBeUndefined();
  const html = renderToStaticMarkup(createElement(RootLayout, null, '本文'));
  expect(html).toContain('https://www.googletagmanager.com/gtag/js?id=G-TEST');
});

test('エミュレータのアドレスが環境に残っていても、無効なら各SDKは指定したアプリの設定で初期化する', async () => {
  const auth = getFirebaseAuth();
  try {
    expect(auth.emulatorConfig).toBeNull();
    const db = getFirebaseFirestore();
    expect(db.app).toBe(auth.app);
    expect(db.toJSON()).toMatchObject({ settings: { host: 'firestore.googleapis.com', ssl: true } });
    const storage = getFirebaseStorage();
    expect(storage.app).toBe(auth.app);
    expect(ref(storage).bucket).toBe('demo-dice-production-config.appspot.com');
  } finally {
    await deleteApp(auth.app);
  }
});
