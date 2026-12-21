import type { ComponentProps, FC, ReactNode } from 'react';
import { twMerge } from 'tailwind-merge';

import { CustomLink } from '@/shared/components/elements/CustomLink';
import { TitleLogo } from '@/shared/components/elements/TitleLogo';
import { appVersion } from '@/shared/lib/const';

import { FeedbackButton } from './FeedbackButton';

type HeaderProps = ComponentProps<'header'> & {
  account?: ReactNode;
};

export const Header: FC<HeaderProps> = ({ account, className, ...props }) => {
  return (
    <header
      className={twMerge('@container flex items-center justify-between gap-2 border-b px-4 py-2', className)}
      {...props}
    >
      <div className="flex min-w-0 items-center gap-2">
        <CustomLink
          href="/"
          className="min-w-0 transition-opacity duration-100 hover:opacity-70"
          aria-label="ダイススペック"
        >
          <TitleLogo className="h-5 w-auto max-w-full text-slate-800 max-sm:h-7 max-sm:w-40" />
        </CustomLink>
        <div className="shrink-0 @max-[17rem]:hidden">v{appVersion}</div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {account}
        <FeedbackButton />
      </div>
    </header>
  );
};
