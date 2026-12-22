import type { MDXContent } from 'mdx/types';

import { contents } from '../../contents';
import { articlesForRoute, getArticleForRoute, getCategory } from '../../routes';
import { BlogArticle, getArticleMetadata } from './_components/BlogArticle';

type Props = { params: Promise<{ category: string; slug: string }> };

const posts = import.meta.glob<{ default: MDXContent }>('./_contents/*/*.mdx');

const resolveArticle = async ({ params }: Props) => {
  const { category, slug } = await params;
  return getArticleForRoute(getCategory(category), slug);
};

export const generateMetadata = async (props: Props) => getArticleMetadata(await resolveArticle(props));

export default async function Page(props: Props) {
  const route = await resolveArticle(props);
  const {
    section: { category },
    article: { slug },
  } = route;
  const { default: Post } = await posts[`./_contents/${category}/${slug}.mdx`]();
  return (
    <BlogArticle {...route}>
      <Post />
    </BlogArticle>
  );
}

export const generateStaticParams = async () => {
  return contents.flatMap(({ category, articles }) =>
    articlesForRoute(articles).map((article) => ({ category, slug: article.slug })),
  );
};

export const dynamicParams = false;
