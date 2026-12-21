import type { IconProps } from '@tabler/icons-react';
import type { FC, ReactNode } from 'react';

import { H1 } from '@/shared/components/Typography/H1';

type PageTitleProps = {
  icon: FC<IconProps>;
  children?: ReactNode;
};

export const PageTitle: FC<PageTitleProps> = ({ icon: Icon, children }) => (
  <H1 className="flex items-center gap-2 text-3xl lg:text-4xl">
    <Icon className="size-10" />
    <span className="min-w-0 wrap-anywhere">{children}</span>
  </H1>
);
