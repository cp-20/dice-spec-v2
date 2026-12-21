import { renderToStaticMarkup } from 'react-dom/server';

import PricingPage from './page';

test('料金ページはアップグレード、プラン比較、よくある質問の順で読める', () => {
  const page = new DOMParser().parseFromString(renderToStaticMarkup(<PricingPage />), 'text/html');
  expect(Array.from(page.querySelectorAll('h2'), (heading) => heading.textContent)).toEqual([
    'アップグレードでより便利に',
    'フリープランとPROプランの違い',
    'よくある質問',
  ]);
});
