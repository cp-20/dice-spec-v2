import type { ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const roots = import.meta.glob<ComponentType<{ error: Error }>>('./{layout,global-*}.tsx', {
  eager: true,
  import: 'default',
});

afterEach(() => {
  delete process.env.SENTRY_RELEASE;
});

test.each(Object.entries(roots))('%sは、Sentryに送るリリースを本文の先頭で渡す', (_, Root) => {
  process.env.SENTRY_RELEASE = 'test-release';
  const html = renderToStaticMarkup(<Root error={new Error('処理が失敗しました')} />);
  expect(html).toMatch(/<body[^>]*><script>SENTRY_RELEASE=\{id:"test-release"\}<\/script>/);
});
