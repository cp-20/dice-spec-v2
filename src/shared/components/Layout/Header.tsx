'use client';

import { IconMessageReply } from '@tabler/icons-react';
import { type ComponentProps, type FC, type ReactNode, useState } from 'react';
import { twMerge } from 'tailwind-merge';

import { CustomLink } from '@/shared/components/elements/CustomLink';
import { loadOnDemand } from '@/shared/components/elements/loadOnDemand';
import { TitleLogo } from '@/shared/components/elements/TitleLogo';
import { Button } from '@/shared/components/ui/button';
import { appVersion } from '@/shared/lib/const';
import { captureClientException } from '@/shared/lib/sentryClient';

const loadFeedbackDialog = () => import('./FeedbackDialog').then((mod) => mod.FeedbackDialog);
const prefetchFeedback = () => void loadFeedbackDialog().catch(captureClientException);
const FeedbackDialog = loadOnDemand('フィードバック', loadFeedbackDialog, {
  compact: true,
  loading: (
    <Button variant="outline" size="icon" className="size-8" disabled title="フィードバックを読み込み中">
      <IconMessageReply className="size-5" />
    </Button>
  ),
});

type HeaderProps = ComponentProps<'header'> & {
  account?: ReactNode;
};

export const Header: FC<HeaderProps> = ({ account, className, ...props }) => {
  const [feedbackLoaded, setFeedbackLoaded] = useState(false);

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
        {feedbackLoaded ? (
          <FeedbackDialog />
        ) : (
          <Button
            variant="outline"
            size="icon"
            className="size-8"
            title="フィードバック"
            onPointerEnter={prefetchFeedback}
            onFocus={prefetchFeedback}
            onClick={() => setFeedbackLoaded(true)}
          >
            <IconMessageReply className="size-5" />
          </Button>
        )}
      </div>
    </header>
  );
};
