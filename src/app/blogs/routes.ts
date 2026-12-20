import { notFound } from 'next/navigation';

import { buildEnv } from '@/shared/lib/env';
import { constructUrl } from '@/shared/lib/metadataGenerator';

import { type CategoryContent, type ContentArticle, contents } from './contents';

export const getCategory = (category: string) => {
  const entry = contents.find((item) => item.category === category);
  if (!entry) notFound();
  return entry;
};

// 下書きのプレビューは直接URLだけに許可する。公開一覧やサイトマップには使わない。
export const articlesForRoute = (articles: ContentArticle[], mode = buildEnv.nodeEnv) =>
  mode === 'development' ? articles : articles.filter((article) => article.isPublished);

export const getArticleForRoute = (section: CategoryContent, slug: string, mode?: string) => {
  const article = articlesForRoute(section.articles, mode).find((item) => item.slug === slug);
  if (!article) notFound();
  return { section, article };
};

export const blogSitemapEntries = (sections: CategoryContent[]) =>
  sections.flatMap(({ category, articles }) =>
    articles
      .filter((article) => article.isPublished)
      .map((article) => ({
        url: constructUrl(`/blogs/${category}/${article.slug}`),
        lastModified: article.updatedAt,
      })),
  );
