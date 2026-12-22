import { IconChevronRight } from '@tabler/icons-react';
import { type FC, Fragment } from 'react';

import { CustomLink } from '@/shared/components/elements/CustomLink';

import type { CategoryContent, ContentArticle } from '../contents';

type BlogBreadcrumbProps = {
  category: CategoryContent;
  article?: ContentArticle;
};

export const BlogBreadCrumb: FC<BlogBreadcrumbProps> = ({ category, article }) => {
  const ancestors = [
    { href: '/blogs', name: 'ブログトップ' },
    ...(article ? [{ href: `/blogs/${category.category}`, name: category.name }] : []),
  ];
  return (
    <nav aria-label="パンくず">
      <ol className="flex flex-wrap items-center gap-1.5 text-sm wrap-break-word text-muted-foreground sm:gap-2.5">
        {ancestors.map(({ href, name }) => (
          <Fragment key={href}>
            <li className="inline-flex items-center">
              <CustomLink href={href} className="transition-colors hover:text-foreground">
                {name}
              </CustomLink>
            </li>
            <li aria-hidden="true">
              <IconChevronRight className="size-3.5" />
            </li>
          </Fragment>
        ))}
        <li aria-current="page" className="font-medium text-foreground">
          {article?.title ?? category.name}
        </li>
      </ol>
    </nav>
  );
};
