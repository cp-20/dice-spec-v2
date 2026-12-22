import { checkSite } from '../scripts/check-site.mjs';
import { test } from './fixtures/app';

test('デプロイの確認は、正常に動くアプリを異常と判定しない', async ({ baseURL }) => {
  await checkSite(baseURL!, { timeoutMs: 20_000 });
});
