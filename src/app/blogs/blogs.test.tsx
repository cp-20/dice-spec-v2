import { existsSync, readFileSync } from 'node:fs';

import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import sitemap from '@/app/sitemap';

import { BlogArticle, getArticleMetadata } from './[category]/[slug]/_components/BlogArticle';
import { BlogLink, NextArticle } from './[category]/[slug]/_components/BlogLink';
import Article, {
  generateMetadata as articleMetadata,
  generateStaticParams as articlePaths,
} from './[category]/[slug]/page';
import Category, {
  generateMetadata as categoryMetadata,
  generateStaticParams as categoryPaths,
} from './[category]/page';
import { contents, type ContentArticle } from './contents';
import BlogLayout from './layout';
import BlogTop, { generateMetadata } from './page';
import { articlesForRoute, blogSitemapEntries, getArticleForRoute } from './routes';

const origin = 'https://dicespec.app';
const params = (category: string, slug: string) => ({ params: Promise.resolve({ category, slug }) });
const html = (node: ReactNode) => new DOMParser().parseFromString(renderToStaticMarkup(node), 'text/html');
const links = (document: Document) =>
  Array.from(document.querySelectorAll('a[href]'), (link) => link.getAttribute('href'));
const published = contents.flatMap((category) =>
  category.articles.filter((a) => a.isPublished).map((article) => ({ category, article })),
);
const slugOf = ({ category, article }: (typeof published)[number]) => ({
  category: category.category,
  slug: article.slug,
});

test('記事・カテゴリの静的パス、一覧、サイトマップは公開記事に一致し、重複しない', async () => {
  expect(await generateMetadata({ params: Promise.resolve({}), searchParams: Promise.resolve({}) })).toMatchObject({
    alternates: { canonical: origin + '/blogs' },
  });
  const paths = await articlePaths();
  const categories = await categoryPaths();
  expect(categories).toEqual(contents.map(({ category }) => ({ category })));
  expect(paths).toEqual(published.map(slugOf));
  const map = sitemap();
  expect(new Set(map.map((entry) => entry.url)).size).toBe(map.length);
  expect(map.map((entry) => entry.url)).not.toContain(origin + '/analyze-logs/list');
  const top = html(
    <BlogLayout>
      <BlogTop />
    </BlogLayout>,
  );
  expect(top.querySelector('main h1')?.textContent).toBe('ブログトップ');
  for (const { category, name, description, articles } of contents) {
    const url = '/blogs/' + category;
    const props = params(category, '');
    expect(await categoryMetadata(props)).toMatchObject({ alternates: { canonical: origin + url }, description });
    expect(links(top)).toContain(url);
    const listing = html(await Category(props));
    expect(listing.querySelector('h1')?.textContent).toBe(name);
    expect(listing.querySelector('[aria-current=page]')?.textContent).toBe(name);
    expect(links(listing)).toContain('/blogs');
    const expected = articles.filter((article) => article.isPublished).map((article) => url + '/' + article.slug);
    for (const page of [top, listing]) {
      expect(links(page).filter((href) => href?.startsWith(url + '/'))).toEqual(expected);
    }
    expect(map.filter((entry) => entry.url.startsWith(origin + url + '/')).map((entry) => entry.url)).toEqual(
      expected.map((path) => origin + path),
    );
  }
});

test.each(published)(
  '公開記事 $article.slug は実際のMDXを表示し、見出し・日付・OG・構造化データ・画像パスが一致する',
  async ({ category, article }) => {
    const props = params(category.category, article.slug);
    const canonical = origin + '/blogs/' + category.category + '/' + article.slug;
    const og = origin + '/assets/blog-images/og/' + category.category + '/' + article.slug + '.png';
    expect(await articleMetadata(props)).toMatchObject({
      alternates: { canonical },
      description: article.description,
      openGraph: {
        type: 'article',
        images: og,
        publishedTime: article.publishedAt.toISOString(),
        modifiedTime: article.updatedAt.toISOString(),
      },
      robots: { index: true, follow: true },
    });
    expect(sitemap()).toContainEqual({ url: canonical, lastModified: article.updatedAt });
    const page = html(await Article(props));
    expect(page.querySelectorAll('h1')).toHaveLength(1);
    expect(page.querySelector('h1')?.textContent?.replaceAll(/\s/g, '')).toBe(article.title.replaceAll(/\s/g, ''));
    expect(page.querySelector('[aria-current=page]')?.textContent).toBe(article.title);
    expect(links(page)).toEqual(expect.arrayContaining(['/blogs', '/blogs/' + category.category]));
    const data = JSON.parse(page.querySelector('script[type="application/ld+json"]')!.textContent!);
    expect(data).toMatchObject({
      '@type': 'BlogPosting',
      headline: article.title,
      mainEntityOfPage: canonical,
      image: og,
      datePublished: article.publishedAt.toISOString(),
      dateModified: article.updatedAt.toISOString(),
    });
    expect(existsSync('public' + new URL(og).pathname)).toBe(true);
    for (const img of page.querySelectorAll('img')) {
      const src = new URL(img.getAttribute('src')!, origin);
      const path = src.searchParams.get('url') ?? src.pathname;
      const file = 'public' + decodeURIComponent(path);
      expect(existsSync(file)).toBe(true);
      if (!file.endsWith('.png') || !img.width || !img.height) continue;
      // PNGのIHDRにある縦横比と違うと、画像が読み込まれたときに記事の続きが動く。
      const png = readFileSync(file);
      expect.soft(img.width * png.readUInt32BE(20), file).toBe(img.height * png.readUInt32BE(16));
    }
  },
);

const draft: ContentArticle = {
  isPublished: false,
  title: '新しい記事',
  shortTitle: '次回',
  description: '下書き',
  slug: 'new',
};
const released: ContentArticle = {
  ...draft,
  slug: 'released',
  title: '公開された記事',
  isPublished: true,
  publishedAt: new Date('2026-01-31T15:00:00Z'),
  updatedAt: new Date('2026-02-01T15:00:00Z'),
};
const series = { category: 'sample', name: '連載', description: 'サンプル', articles: [released, draft] };

test.each(['production', 'test'])('%s では下書きの静的パスを生成せず、直接URLでも404になる', (mode) => {
  expect(articlesForRoute(series.articles, mode)).toEqual([released]);
  expect(() => getArticleForRoute(series, draft.slug, mode)).toThrow(
    expect.objectContaining({ digest: expect.stringContaining('404') }),
  );
});

test('開発サーバーで下書きの本文を確認できる。公開日時や構造化データは付けず検索対象から外す', () => {
  expect(articlesForRoute(series.articles, 'development')).toEqual(series.articles);
  const preview = getArticleForRoute(series, draft.slug, 'development');
  const metadata = getArticleMetadata(preview);
  expect(metadata).toMatchObject({
    robots: { index: false, follow: false },
    description: draft.description,
    alternates: { canonical: origin + '/blogs/sample/new' },
  });
  expect(metadata.openGraph).not.toHaveProperty('publishedTime');
  expect(metadata.openGraph).not.toHaveProperty('modifiedTime');
  const page = html(
    <BlogArticle {...preview}>
      <h1>下書き本文</h1>
    </BlogArticle>,
  );
  expect(page.querySelector('h1')?.textContent).toBe('下書き本文');
  expect(page.querySelector('[aria-current=page]')?.textContent).toBe(draft.title);
  expect(page.body.textContent).toContain('投稿日: 未公開');
  expect(page.body.textContent).toContain('最終更新日: 未公開');
  expect(page.querySelector('script[type="application/ld+json"]')).toBeNull();
});

test('公開記事の日付は日本時間で表示し、サイトマップには公開記事の最終更新日時だけを載せる', () => {
  const post = getArticleForRoute(series, released.slug, 'production');
  const page = html(
    <BlogArticle {...post}>
      <h1>{released.title}</h1>
    </BlogArticle>,
  );
  expect(page.body.textContent).toContain('投稿日: 2026年2月1日');
  expect(page.body.textContent).toContain('最終更新日: 2026年2月2日');
  expect(blogSitemapEntries([series])).toEqual([
    { url: origin + '/blogs/sample/released', lastModified: released.updatedAt },
  ]);
});

test('次の記事が下書きなら案内に本文と記事リンクを出さない', () => {
  const next = html(<NextArticle category={series.category} article={draft} />);
  expect(links(next)).toEqual([]);
  expect(next.body.textContent).toContain('次回はまだ公開されていません');
});

test('次の記事の指定が存在しない場合は下書きの案内を出さず、参照先の誤りを示す', () => {
  const category = contents[0].category;
  expect(() => html(<BlogLink category={category} slug="missing" />)).toThrow(`Article not found: ${category}/missing`);
});

test('未登録のカテゴリや記事とそのメタデータは404として扱う', async () => {
  const unknown = params('missing', 'unknown');
  for (const route of [Category, categoryMetadata, Article, articleMetadata]) {
    await expect(route(unknown)).rejects.toMatchObject({ digest: expect.stringContaining('404') });
  }
  const absent = params(contents[0].category, 'unknown');
  await expect(Article(absent)).rejects.toMatchObject({ digest: expect.stringContaining('404') });
  await expect(articleMetadata(absent)).rejects.toMatchObject({ digest: expect.stringContaining('404') });
});
