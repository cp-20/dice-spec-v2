import { createRequire } from 'node:module';

import { clientReferences } from 'vinext/shims/internal/client-reference-loader';

import { reloadOnceOnChunkLoadError } from './chunkLoadRecovery';
import {
  asError,
  clientExceptionFingerprint,
  isThrownByInjectedScript,
  shouldReportClientException,
} from './clientException';

test('読み込み失敗は元の例外を維持し、Error以外の拒否理由もcauseから確認できる', () => {
  const error = new TypeError('読み込みに失敗しました');
  expect(asError(error, '再読み込み')).toBe(error);
  const reason = { code: 'cancelled' };
  const wrapped = asError(reason, '読み込みを中止しました');
  expect(wrapped).toBeInstanceOf(Error);
  expect(wrapped.message).toBe('読み込みを中止しました');
  expect(wrapped.cause).toBe(reason);
});

test('発生位置がアプリの配信物にない例外だけを注入されたコードとみなし、位置が分からない例外は判断しない', () => {
  const app = { filename: 'app:///_next/static/chunks/a.js', lineno: 1 };
  const page = { filename: 'app:///dice', lineno: 503 };
  const extension = { filename: 'chrome-extension://abcdef/content.js', lineno: 7 };
  const inline = { filename: '<anonymous>', lineno: 1 };
  const native = { filename: '[native code]' };
  const injected = (...frames: { filename?: string; lineno?: number }[]) =>
    isThrownByInjectedScript(frames, '/_next/static/');

  expect(injected(page, page)).toBe(true);
  expect(injected(extension, native)).toBe(true);
  expect(injected(inline)).toBe(true);
  expect(injected(app)).toBe(false);
  expect(injected(extension, app)).toBe(false);
  expect(injected()).toBe(false);
  expect(injected(native, {})).toBe(false);
  expect(injected({ filename: 'app:///dice', lineno: 0 })).toBe(false);
});

// 開発版と本番版で文言が違うため、本番版の React から実際の例外を得る。
const productionInvalidHookCall = () => {
  const load = createRequire(import.meta.url);
  const environment = process.env.NODE_ENV;
  try {
    Object.assign(process.env, { NODE_ENV: 'production' });
    const { useState } = load('react') as typeof import('react');
    const { createRoot } = load('react-dom/client') as typeof import('react-dom/client');
    const { flushSync } = load('react-dom') as typeof import('react-dom');
    const root = createRoot(document.createElement('div'));
    flushSync(() => root.render('表示'));
    try {
      return useState();
    } catch (error) {
      return error;
    } finally {
      flushSync(() => root.unmount());
    }
  } finally {
    Object.assign(process.env, { NODE_ENV: environment });
  }
};

// 読み込んだチャンクが部品を登録しなかったときに、vinext が投げる例外。
const missingClientReference = () => clientReferences['e95fb25d5723']!().catch((error: unknown) => error);

test.each([
  ['フックでない関数の呼び出し', productionInvalidHookCall, '#321'],
  ['登録されていない部品の参照', missingClientReference, 'client reference not found'],
])('LINE 内ブラウザでチャンクの中身が入れ替わったときだけ送らず、一度だけ読み直す (%s)', async (_, fail, message) => {
  const error = await fail();
  expect(error).toMatchObject({ message: expect.stringContaining(message) });
  expect(shouldReportClientException(error)).toBe(true);
  expect(reloadOnceOnChunkLoadError(error)).toBe(false);
  const settings = (window as unknown as import('happy-dom').Window).happyDOM.settings;
  const previous = settings.navigator.userAgent;
  try {
    settings.navigator.userAgent = 'Line/26.16.1';
    expect(shouldReportClientException(error)).toBe(false);
    expect(shouldReportClientException(new Error('Minified React error #310; visit'))).toBe(true);
    expect(reloadOnceOnChunkLoadError(error)).toBe(true);
    expect(sessionStorage.getItem('dicespec-chunk-reload')).not.toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 0));
  } finally {
    settings.navigator.userAgent = previous;
    sessionStorage.clear();
  }
});

test('名前やスタックを持たない例外でも分類できる', () => {
  expect(clientExceptionFingerprint('障害')).toEqual(['{{ default }}', '障害']);
  expect(clientExceptionFingerprint(null)).toEqual(['{{ default }}', 'null']);
  expect(clientExceptionFingerprint({ name: 3, message: 42 })).toEqual(['{{ default }}', '[object Object]']);
  expect(shouldReportClientException('Loading chunk main-a failed')).toBe(false);
  expect(shouldReportClientException('Loading application failed')).toBe(true);
});
