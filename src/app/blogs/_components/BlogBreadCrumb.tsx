import type { FC } from 'react';

import { CustomLink } from '@/shared/components/elements/CustomLink';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/shared/components/ui/breadcrumb';

import type { CategoryContent, ContentArticle } from '../contents';

type BlogBreadcrumbProps = {
  category: CategoryContent;
  article?: ContentArticle;
};

export const BlogBreadCrumb: FC<BlogBreadcrumbProps> = ({ category, article }) => (
  <Breadcrumb aria-label="パンくず">
    <BreadcrumbList>
      <BreadcrumbItem>
        <BreadcrumbLink asChild>
          <CustomLink href="/blogs">ブログトップ</CustomLink>
        </BreadcrumbLink>
      </BreadcrumbItem>
      <BreadcrumbSeparator />
      {article && (
        <>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <CustomLink href={`/blogs/${category.category}`}>{category.name}</CustomLink>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
        </>
      )}
      <BreadcrumbItem>
        <BreadcrumbPage>{article?.title ?? category.name}</BreadcrumbPage>
      </BreadcrumbItem>
    </BreadcrumbList>
  </Breadcrumb>
);
