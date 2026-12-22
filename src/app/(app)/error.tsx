'use client';

import { IconExclamationCircle } from '@tabler/icons-react';

import { Button } from '@/shared/components/ui/button';
import { reloadPage } from '@/shared/lib/chunkLoadRecovery';
import { recoverOrReport } from '@/shared/lib/renderError';

export default function ErrorPage({ error }: { error: unknown }) {
  return (
    <div ref={() => recoverOrReport(error)} className="h-full flex flex-col items-center justify-center space-y-4">
      <IconExclamationCircle className="size-10" />
      <p>予期せぬエラーが発生しました</p>
      <Button onClick={reloadPage}>再読み込み</Button>
    </div>
  );
}
