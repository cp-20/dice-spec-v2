import { setTimeout as sleep } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';

// 静的なページはビルド時のHTMLが返るため、Worker での描画は解析の詳細ページで確かめる。
export const pages = [
  '/',
  '/dice',
  '/expect',
  '/analyze-logs',
  '/ccfolia',
  '/pricing',
  '/blogs',
  '/analyze-logs/deploy-check',
];

/**
 * 画面と API が応答することを確かめ、画面ごとにリリースと参照する JS、CSS を返す。
 * @param {string} origin
 * @param {{ expected?: Record<string, Page>, timeoutMs?: number, intervalMs?: number }} [options]
 *   expected には切り替え前に確認した結果を渡し、同じ Version の画面が返るまで待つ。
 * @returns {Promise<Record<string, Page>>}
 * @typedef {{ release?: string, assets: string[] }} Page
 */
export const checkSite = async (origin, { expected, timeoutMs = 60_000, intervalMs = 2_000 } = {}) => {
  const deadline = Date.now() + timeoutMs;
  // 全体をやり直すと、100件を超える要求のどれかが偶然失敗するだけで通らなくなるため、要求ごとに再試行する。
  const request = async (path, init, read) => {
    for (;;) {
      try {
        const signal = AbortSignal.timeout(10_000);
        return await read(await fetch(new URL(path, origin), { redirect: 'error', signal, ...init }));
      } catch (error) {
        if (Date.now() >= deadline) {
          const reason = [error.message, error.cause?.code].filter(Boolean).join(': ');
          throw new Error(`${new URL(path, origin)} を確認できません (${reason})`, { cause: error });
        }
      }
      await sleep(intervalMs);
    }
  };

  const checkPage = (path) =>
    request(path, {}, async (response) => {
      const html = await response.text();
      const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
      if (!response.ok || !canonical || new URL(canonical).pathname !== path) {
        throw new Error(`HTTP ${response.status}, canonical ${canonical}`);
      }
      const assets = new Set([...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map((match) => match[1]));
      if (assets.size === 0) throw new Error('JS と CSS への参照がない');
      const release = html.match(/SENTRY_RELEASE=\{id:"([^"]+)"\}/)?.[1];
      const page = { release, assets: [...assets].sort((a, b) => a.localeCompare(b)) };
      if (expected && !isDeepStrictEqual(page, expected[path])) throw new Error('別の Version の画面');
      return page;
    });
  // 顧客用の API や Webhook を呼ぶと、再試行のたびに監査用の Discord へ通知されるため、存在しないパスで確かめる。
  await request('/api/stripe/deploy-check', { method: 'POST' }, async (response) => {
    const body = await response.text();
    if (response.status !== 404 || body !== '404 Not Found') throw new Error(`HTTP ${response.status}`);
  });

  /** @type {Record<string, Page>} */
  const found = {};
  // 画面の描画は Worker の CPU 時間を使う。並列に再試行すると、不調の本番にさらに負荷をかける。
  for (const path of pages) found[path] = await checkPage(path);
  const pending = new Set(Object.values(found).flatMap(({ assets }) => assets)).values();
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (const path of pending) {
        await request(path, { method: 'HEAD' }, ({ ok, status }) => {
          if (!ok) throw new Error(`HTTP ${status}`);
        });
      }
    }),
  );
  return found;
};
