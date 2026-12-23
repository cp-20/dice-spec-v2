'use client';

import { useSetAtom } from 'jotai';

import { Button } from '@/shared/components/ui/button';

import { retryAccountAtom } from './accountStore';

export const AccountReadError = ({ message }: { message: string }) => {
  const retry = useSetAtom(retryAccountAtom);
  return (
    <div className="space-y-2 text-sm">
      <p role="alert">{message}</p>
      <Button type="button" variant="outline" onClick={retry}>
        再試行
      </Button>
    </div>
  );
};
