'use client';

import { loadOnDemand } from '@/shared/components/elements/loadOnDemand';
import { Skeleton } from '@/shared/components/ui/skeleton';

// 認証UIの遅延チャンク取得が失敗しても、オフラインで使える本文を破棄しない。
export const AuthWidget = loadOnDemand(
  '認証',
  () => import('./FirebaseAuthWidget').then((mod) => mod.FirebaseAuthWidget),
  {
    compact: true,
    loading: <Skeleton className="size-8 rounded-full" />,
  },
);
