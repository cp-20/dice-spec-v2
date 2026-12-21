import { renderToStaticMarkup } from 'react-dom/server';

import PricingPage from './page';

test('契約確認前の料金ページは登録案内、プラン比較、よくある質問の順に表示し、購入は開始できない', () => {
  const page = new DOMParser().parseFromString(renderToStaticMarkup(<PricingPage />), 'text/html');
  expect(page.querySelector('h1')?.textContent).toBe('PROプラン');
  expect(Array.from(page.querySelectorAll('h2'), (heading) => heading.textContent)).toEqual([
    'アップグレードでより便利に',
    'フリープランとPROプランの違い',
    'よくある質問',
  ]);
  expect(page.body.textContent).toContain('ログインするとPROプランに登録できます');
  expect(page.body.textContent).not.toContain('PROプランをはじめる');
});
