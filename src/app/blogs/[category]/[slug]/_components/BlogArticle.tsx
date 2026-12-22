import type { Metadata } from 'next';
import type { PropsWithChildren } from 'react';

import { BlogBreadCrumb } from '@/app/blogs/_components/BlogBreadCrumb';
import { BlogCover, blogCoverPath } from '@/app/blogs/_components/BlogPicture';
import type { CategoryContent, ContentArticle } from '@/app/blogs/contents';
import { JsonLd } from '@/shared/components/elements/JsonLd';
import { appBaseUrl, constructUrl, metadataHelper } from '@/shared/lib/metadataGenerator';

type BlogArticleProps = { section: CategoryContent; article: ContentArticle };

export const getArticleMetadata = ({ section: { category }, article }: BlogArticleProps): Metadata => {
  const { title, description, slug } = article;

  const og = `${appBaseUrl}${blogCoverPath(category, slug)}`;

  const base = metadataHelper({
    title,
    description,
    path: `/blogs/${category}/${slug}`,
    ogp: og,
    noIndex: !article.isPublished,
    noFollow: !article.isPublished,
  });

  return {
    ...base,
    openGraph: {
      ...base.openGraph,
      type: 'article',
      ...(article.isPublished && {
        publishedTime: article.publishedAt.toISOString(),
        modifiedTime: article.updatedAt.toISOString(),
      }),
    },
  };
};

const formatDate = (date: Date) =>
  date.toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Tokyo' });

export const BlogArticle = ({ section, article, children }: PropsWithChildren<BlogArticleProps>) => {
  const { category } = section;
  const { slug } = article;

  return (
    <div className="max-w-2xl mx-auto pt-8 sm:px-8 px-4 pb-32 w-screen">
      {article.isPublished && (
        <JsonLd
          data={{
            '@context': 'https://schema.org',
            '@type': 'BlogPosting',
            headline: article.title,
            description: article.description,
            image: `${appBaseUrl}${blogCoverPath(category, slug)}`,
            datePublished: article.publishedAt.toISOString(),
            dateModified: article.updatedAt.toISOString(),
            author: { '@type': 'Person', name: 'cp20', url: 'https://github.com/cp-20' },
            mainEntityOfPage: constructUrl(`/blogs/${category}/${slug}`),
          }}
        />
      )}
      <div className="mb-8">
        <BlogBreadCrumb category={section} article={article} />
      </div>
      <div className="relative w-full aspect-1200/630 mb-8 border border-slate-50">
        <BlogCover category={category} slug={slug} alt="" priority />
      </div>
      <div className="text-slate-500 flex flex-col gap-1 items-end mb-8">
        <div>投稿日: {article.isPublished ? formatDate(article.publishedAt) : '未公開'}</div>
        <div>最終更新日: {article.isPublished ? formatDate(article.updatedAt) : '未公開'}</div>
      </div>
      {children}
      <footer className="mt-8">
        <div className="text-slate-500 text-sm">
          ※本文中の挿絵には{' '}
          <a href="https://twitter.com/sora_douhu" className="underline hover:text-slate-600">
            空どうふ (@sora_douhu)
          </a>{' '}
          さんの{' '}
          <a href="https://seiga.nicovideo.jp/seiga/im11640678" className="underline hover:text-slate-600">
            ピョコピョコしてる足立レイ立ち絵素材
          </a>{' '}
          を一部加工してお借りしています
        </div>
      </footer>
    </div>
  );
};
