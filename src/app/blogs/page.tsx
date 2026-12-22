import { IconChevronRight } from '@tabler/icons-react';

import { BlogCard } from '@/features/blog/BlogCard';
import { contents } from '@/features/blog/contents';
import { CustomLink } from '@/shared/components/elements/CustomLink';
import { type MetadataGenerator, metadataHelper, viewportGenerator } from '@/shared/lib/metadataGenerator';

export const generateMetadata: MetadataGenerator = async () => {
  return metadataHelper({
    title: 'ブログ',
    description: 'ダイススペックブログ記事のトップです。TRPGと数学に関する様々な記事を掲載しています。',
    path: '/blogs',
  });
};

export const viewport = viewportGenerator();

const BlogTopPage = () => {
  return (
    <div className="mx-auto max-w-5xl p-6">
      <h1 className="text-3xl font-bold mb-4">ブログトップ</h1>

      <div className="space-y-16">
        {contents.map((category, section) => (
          <div key={category.category}>
            <h2 className="text-xl font-bold mb-1">
              <CustomLink
                href={`/blogs/${category.category}`}
                className="flex items-center gap-1 text-blue-500 underline"
              >
                <span className="min-w-0 wrap-anywhere">{category.name}</span>
                <IconChevronRight />
              </CustomLink>
            </h2>
            <p className="text-sm text-slate-500 mb-4">{category.description}</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {category.articles
                .filter((article) => article.isPublished)
                .map((article, index) => (
                  <BlogCard
                    key={article.slug}
                    category={category.category}
                    article={article}
                    priority={section === 0 && index === 0}
                  />
                ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default BlogTopPage;
