'use client';

import { IconMessageReply } from '@tabler/icons-react';
import { useState } from 'react';

import { FeedbackForm } from '@/shared/components/elements/FeedbackForm';
import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogTrigger } from '@/shared/components/ui/dialog';

export const FeedbackDialog = () => {
  const [open, setOpen] = useState(true);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="icon" className="size-8" title="フィードバック">
          <IconMessageReply className="size-5" />
        </Button>
      </DialogTrigger>
      <DialogContent
        className="sm:max-w-2xl"
        title="フィードバック"
        description="不具合の報告には、直前の操作もお書きください。"
      >
        <FeedbackForm hideLabel onSubmitted={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
};
