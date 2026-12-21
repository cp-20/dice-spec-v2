import Image from 'next/image';
import type { FC } from 'react';

import { CustomLink } from '@/shared/components/elements/CustomLink';

import type { ContentArticle } from '../contents';

type BlogCardProps = {
  category: string;
  article: ContentArticle;
};

export const BlogCard: FC<BlogCardProps> = ({ category, article }) => {
  const { slug } = article;
  return (
    <div className="@container w-full">
      <CustomLink
        href={`/blogs/${category}/${slug}`}
        className="w-full flex @max-lg:flex-col border rounded-md overflow-hidden group hover:opacity-80 transition-opacity duration-100"
      >
        <div className="@max-lg:w-full @lg:h-32 aspect-1200/630 relative">
          <Image
            src={`/assets/blog-images/og/${category}/${slug}.png`}
            alt=""
            fill
            sizes="(max-width: 1024px) 100vw, 240px"
          />
        </div>
        <div className="px-4 py-2 bg-slate-50 flex flex-col justify-center gap-1 flex-1">
          <div className="text-slate-700 font-bold">{article.shortTitle}</div>
          <div className="text-slate-400 text-xs">{article.description}</div>
        </div>
      </CustomLink>
    </div>
  );
};
