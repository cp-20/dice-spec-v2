import type { FC } from 'react';

import { BlogPicture } from '@/app/blogs/_components/BlogPicture';
import { cn } from '@/shared/lib/shadcn-utils';

type Props = {
  src: string;
  alt: string;
  width: number;
  height: number;
  border?: boolean;
};

export const BlogImage: FC<Props> = ({ src, alt, width, height, border }) => {
  return (
    <div className={cn('mt-4 mb-8 flex justify-center', border && 'border rounded-md overflow-hidden')}>
      <BlogPicture src={`/assets/blog-images/${src}`} alt={alt} width={width} height={height} />
    </div>
  );
};
