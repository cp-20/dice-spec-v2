import { reloadOnceOnChunkLoadError } from './chunkLoadRecovery';

const key = 'dicespec-chunk-reload';
const minutesAgo = (minutes: number) => String(Date.now() - minutes * 60_000);

test.each([
  ['初めてなら読み直す', null, true],
  ['1分前に読み直していれば繰り返さない', minutesAgo(1), false],
  ['1時間前に読み直していても、もう一度読み直す', minutesAgo(60), true],
])('チャンクを取得できないとき、%s', async (_, previous, reloads) => {
  if (previous) sessionStorage.setItem(key, previous);
  try {
    expect(reloadOnceOnChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(sessionStorage.getItem(key) !== previous).toBe(reloads);
    await new Promise((resolve) => setTimeout(resolve, 0));
  } finally {
    sessionStorage.clear();
  }
});

test('アプリの不具合では読み直さない', () => {
  expect(reloadOnceOnChunkLoadError(new Error('評価失敗'))).toBe(false);
  expect(sessionStorage.getItem(key)).toBeNull();
});
