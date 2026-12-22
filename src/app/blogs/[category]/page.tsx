import type { Metadata } from 'next';

import { BlogBreadCrumb } from '@/features/blog/BlogBreadCrumb';
import { BlogCard } from '@/features/blog/BlogCard';
import { contents } from '@/features/blog/contents';
import { getCategory } from '@/features/blog/routes';
import { metadataHelper } from '@/shared/lib/metadataGenerator';

type Params = {
  category: string;
};

export const generateMetadata = async ({ params }: { params: Promise<Params> }): Promise<Metadata> => {
  const { category } = await params;
  const cat = getCategory(category);

  return metadataHelper({
    title: cat.name,
    description: cat.description,
    path: `/blogs/${category}`,
  });
};

const CategoryPage = async ({ params }: { params: Promise<Params> }) => {
  const { category } = await params;
  const currentCategory = getCategory(category);

  return (
    <div className="mx-auto max-w-5xl p-6">
      <div className="mb-4">
        <BlogBreadCrumb category={currentCategory} />
      </div>
      <h1 className="text-3xl font-bold mb-4">{currentCategory.name}</h1>
      <p className="text-slate-600 mb-6">{currentCategory.description}</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
        {currentCategory.articles
          .filter((article) => article.isPublished)
          .map((article, index) => (
            <BlogCard key={article.slug} category={category} article={article} priority={index === 0} />
          ))}
      </div>
    </div>
  );
};

export default CategoryPage;

export const generateStaticParams = async () => {
  const categories = [...new Set(contents.map((c) => c.category))];
  return categories.map((category) => ({ category }));
};

export const dynamicParams = false;
