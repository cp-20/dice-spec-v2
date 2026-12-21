'use client';

import { IconShare } from '@tabler/icons-react';
import { useState } from 'react';

import type { DiceResultForCharacter } from '@/features/log-analysis/model';
import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogTrigger } from '@/shared/components/ui/dialog';

import { AnalysisShareDialog } from './AnalysisShareDialog';

export const LogAnalysisShareButton = ({ result }: { result: DiceResultForCharacter }) => {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary" className="w-full">
          <IconShare />
          <span>解析結果をシェア</span>
        </Button>
      </DialogTrigger>
      <AnalysisShareDialog result={result} onClose={() => setOpen(false)} />
    </Dialog>
  );
};
