import { setTimeout as sleep } from 'node:timers/promises';

// 静的なページはビルド時のHTMLが返るため、Worker での描画は解析の詳細ページで確かめる。
const pages = [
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
 * 画面と API が応答することを確かめ、画面ごとに参照する JS と CSS を返す。
 * @param {string} origin
 * @param {{ expected?: Record<string, string>, timeoutMs?: number, intervalMs?: number }} [options]
 *   expected には切り替え前に確認した結果を渡し、同じ Version の画面が返るまで待つ。
 * @returns {Promise<Record<string, string>>}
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
      const found = [...assets].sort((a, b) => a.localeCompare(b)).join('\n');
      if (expected && expected[path] !== found) throw new Error('別の Version の画面');
      return [path, found];
    });
  // 認証や署名のない要求は監査用の Discord に通知されるため、その手前で拒否される入力を送る。
  const checkApi = request(
    '/api/stripe/create-checkout-session',
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' },
    async (response) => {
      const body = await response.text();
      if (response.status !== 400 || !body.includes('"success":false')) throw new Error(`HTTP ${response.status}`);
    },
  );

  const [found] = await Promise.all([Promise.all(pages.map(checkPage)), checkApi]);
  const pending = new Set(found.flatMap(([, assets]) => assets.split('\n'))).values();
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (const path of pending) {
        await request(path, { method: 'HEAD' }, ({ ok, status }) => {
          if (!ok) throw new Error(`HTTP ${status}`);
        });
      }
    }),
  );
  return Object.fromEntries(found);
};
