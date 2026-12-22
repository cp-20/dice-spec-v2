import type { MDXContent } from 'mdx/types';

const posts = import.meta.glob<{ default: MDXContent }>('./contents/*/*.mdx');

export const loadPost = async (category: string, slug: string) => {
  const { default: Post } = await posts[`./contents/${category}/${slug}.mdx`]!();
  return Post;
};
