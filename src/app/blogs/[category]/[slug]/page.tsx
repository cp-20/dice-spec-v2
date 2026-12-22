import { BlogArticle, getArticleMetadata } from '@/features/blog/BlogArticle';
import { contents } from '@/features/blog/contents';
import { loadPost } from '@/features/blog/posts';
import { articlesForRoute, getArticleForRoute, getCategory } from '@/features/blog/routes';

type Props = { params: Promise<{ category: string; slug: string }> };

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
  const Post = await loadPost(category, slug);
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
