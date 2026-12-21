'use client';

import { IconMessageReply } from '@tabler/icons-react';
import { useState } from 'react';

import { loadOnDemand } from '@/shared/components/elements/loadOnDemand';
import { Button } from '@/shared/components/ui/button';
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

export const FeedbackButton = () => {
  const [opened, setOpened] = useState(false);
  return opened ? (
    <FeedbackDialog />
  ) : (
    <Button
      variant="outline"
      size="icon"
      className="size-8"
      title="フィードバック"
      onPointerEnter={prefetchFeedback}
      onFocus={prefetchFeedback}
      onClick={() => setOpened(true)}
    >
      <IconMessageReply className="size-5" />
    </Button>
  );
};
