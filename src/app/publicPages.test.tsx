import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { systemNames } from '@/features/log-analysis/model';
import { JsonLd } from '@/shared/components/elements/JsonLd';
import { appBaseUrl, metadataHelper } from '@/shared/lib/metadataGenerator';

import { LogAnalysisGuide } from './(app)/analyze-logs/_components/LogAnalysisGuide';
import Landing, { generateMetadata as homeMetadata } from './(landing-page)/page';
import Policy, { generateMetadata as policyMetadata } from './(landing-page)/privacy-policy/page';
import Commercial, {
  generateMetadata as commercialMetadata,
} from './(landing-page)/specified-commercial-transactions/page';
import Terms, { generateMetadata as termsMetadata } from './(landing-page)/terms/page';
import Article from './blogs/[category]/[slug]/page';
import BlogCategory from './blogs/[category]/page';
import BlogTop from './blogs/page';
import GlobalError from './global-error';
import GlobalNotFound, { metadata } from './global-not-found';
import RootLayout from './layout';
import NotFound from './not-found';
import sitemap from './sitemap';

const html = (node: ReactNode) => new DOMParser().parseFromString(renderToStaticMarkup(node), 'text/html');
const props = { params: Promise.resolve({}), searchParams: Promise.resolve({}) };

test('トップのマークとロゴは追加の画像取得を待たず初期HTMLだけで表示できる', () => {
  const page = html(<Landing />);
  const hero = page.querySelector('main header')!;
  expect(hero.querySelector('h1')?.textContent).toBe('ダイススペック');
  expect(hero.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(2);
  expect(hero.querySelector('img')).toBeNull();
});

test('トップページ、紹介記事、使い方で、ログ解析で選べる全システムをクトゥルフの版数付きで案内する', async () => {
  const article = html(
    await Article({ params: Promise.resolve({ category: 'stats-for-trpg', slug: '6-tool-introduction' }) }),
  );
  const names = Array.from(article.querySelectorAll('ul[aria-label="対応するゲームシステム"] li'), (item) =>
    item.textContent!.trim(),
  );
  expect(names.map((name) => name.replace(/ \([67]版\)$/, ''))).toEqual(Object.values(systemNames));
  expect(names).toContain('クトゥルフ神話TRPG (6版)');
  expect(names).toContain('新クトゥルフ神話TRPG (7版)');
  expect(html(<LogAnalysisGuide />).body.textContent).toContain(names.join('、'));
  expect(html(<Landing />).querySelector('main a[href="/analyze-logs"]')?.textContent).toContain(names.join('、'));
});

test('ブログのどのページも最初の画像だけをほかの読み込みより優先し、残りは近づくまで読み込まない', async () => {
  const category = 'stats-for-trpg';
  for (const page of [
    BlogTop(),
    await BlogCategory({ params: Promise.resolve({ category }) }),
    await Article({ params: Promise.resolve({ category, slug: '3-practical-calc-first' }) }),
  ]) {
    const [first, ...images] = html(page).querySelectorAll('img');
    expect(first.getAttribute('src')).toContain('/assets/blog-images/og/');
    expect(first.getAttribute('loading')).toBeNull();
    expect(first.getAttribute('fetchpriority')).toBe('high');
    expect(images.length).toBeGreaterThan(0);
    for (const image of images) {
      expect(image.getAttribute('loading')).toBe('lazy');
      expect(image.getAttribute('fetchpriority')).toBeNull();
    }
  }
});

test('見出しと画像を省略した場合はサイト名と共通画像を使い、検索とリンク追跡を別に指定できる', () => {
  expect(metadataHelper({ path: '/example/', description: '案内', noIndex: true })).toMatchObject({
    title: 'ダイススペック',
    alternates: { canonical: appBaseUrl + '/example' },
    openGraph: { title: 'ダイススペック', images: appBaseUrl + '/ogp.png' },
    twitter: { title: 'ダイススペック', images: appBaseUrl + '/ogp.png' },
    robots: { index: false, follow: true },
  });
});
const dataOf = (document: Document) =>
  JSON.parse(document.querySelector('script[type="application/ld+json"]')!.textContent!);

test('日本語のトップページから主要機能と各案内を開け、構造化データと正規URLはサイト直下を指す', async () => {
  const page = html(
    <RootLayout>
      <Landing />
    </RootLayout>,
  );
  expect(page.documentElement.lang).toBe('ja');
  expect(page.querySelectorAll('main h1')).toHaveLength(1);
  expect(page.querySelector('main h1')?.textContent).toBe('ダイススペック');
  expect(await homeMetadata(props)).toMatchObject({
    alternates: { canonical: appBaseUrl },
    robots: { index: true, follow: true },
  });
  expect(dataOf(page)).toEqual({
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'ダイススペック',
    alternateName: 'DiceSpec',
    url: 'https://dicespec.app',
  });
  const hrefs = Array.from(page.querySelectorAll('main a[href]'), (el) => el.getAttribute('href'));
  expect(hrefs).toEqual(
    expect.arrayContaining([
      '/expect',
      '/dice',
      '/analyze-logs',
      '/blogs',
      '/terms',
      '/privacy-policy',
      '/specified-commercial-transactions',
    ]),
  );
  expect(page.querySelector('script[src*="googletagmanager"], link[href*="googletagmanager"]')).toBeNull();
});

test.each([
  ['利用規約', '/terms', Terms, termsMetadata],
  ['プライバシーポリシー', '/privacy-policy', Policy, policyMetadata],
  ['特定商取引法に基づく表記', '/specified-commercial-transactions', Commercial, commercialMetadata],
] as const)(
  '%s には文書名・更新日・サイト内の戻り先があり、サイトマップに掲載する',
  async (title, path, Page, generate) => {
    const page = html(<Page />);
    expect(page.querySelector('h1')?.textContent).toBe(title);
    expect(page.body.textContent).toMatch(/最終更新日: \d{4}-\d{2}-\d{2}/);
    expect(page.querySelector('a[href="/"]')).toBeTruthy();
    expect(page.querySelector('h2')).toBeTruthy();
    expect(await generate(props)).toMatchObject({
      title: expect.stringContaining(title),
      alternates: { canonical: appBaseUrl + path },
    });
    expect(sitemap()).toContainEqual({ url: appBaseUrl + path });
  },
);

test('構造化データの本文にタグや改行を含んでも、元の値を1個のscriptに保持する', () => {
  const data = { headline: 'a</script>\n<b>文字</b>' };
  const page = html(<JsonLd data={data} />);
  expect(page.querySelector('b')).toBeNull();
  expect(dataOf(page)).toEqual(data);
});

test('404と読み込み失敗時に、外部スクリプトに依存せず戻り先と再読み込み手段を示す', () => {
  const page = html(<GlobalNotFound />);
  expect(metadata.title).toBe('404 | DiceSpec');
  const nested = html(
    <main>
      <NotFound />
    </main>,
  );
  expect(nested.title).toBe(metadata.title);
  expect(nested.querySelectorAll('main')).toHaveLength(1);
  expect(nested.querySelector('h1')?.textContent).toBe(page.querySelector('h1')?.textContent);
  expect(page.querySelector('h1')?.textContent).toBe('ページが見つかりません');
  expect(page.querySelector('main a[href="/"]')?.textContent).toBe('トップへ');
  const error = new Error('Internal message');
  for (let render = 0; render < 2; render++) {
    const failure = html(<GlobalError error={error} />);
    expect(failure.querySelector('button')?.textContent).toBe('ページを再読み込み');
    expect(failure.body.textContent).not.toContain(error.message);
    expect(failure.querySelector('script[src]')).toBeNull();
  }
});

test('チャンクの読み込み失敗時は失敗したページを復旧対象として記録し、手動での再読み込みも案内する', async () => {
  const key = 'dicespec-chunk-reload';
  const path = location.pathname + location.search;
  sessionStorage.setItem(key, '/dice?previous=1');
  try {
    const page = html(<GlobalError error={new Error('Loading chunk layout failed')} />);
    expect(page.querySelector('button')?.textContent).toBe('ページを再読み込み');
    expect(sessionStorage.getItem(key)).toBe(path);
    expect(page.body.textContent).not.toContain('Loading chunk');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sessionStorage.getItem(key)).toBe(path);
  } finally {
    sessionStorage.removeItem(key);
  }
});
