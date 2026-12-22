import { test } from './fixtures/app';
import { expectSentryRelease } from './fixtures/sentryRelease';

for (const [name, path] of [
  ['事前に生成したページ', '/dice'],
  ['アクセスのたびに生成するページ', '/analyze-logs'],
  ['存在しないページ', '/no-such'],
] as const) {
  test(`${name}は、Sentryに送るリリースとしてビルドしたコミットを渡す`, async ({ page }) => {
    await page.goto(path);
    await expectSentryRelease(page);
  });
}
