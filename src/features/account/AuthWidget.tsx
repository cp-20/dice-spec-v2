'use client';

import { loadOnDemand } from '@/shared/components/elements/loadOnDemand';
import { Skeleton } from '@/shared/components/ui/skeleton';

export const AuthWidget = loadOnDemand(
  '認証',
  () => import('./ui/FirebaseAuthWidget').then((mod) => mod.FirebaseAuthWidget),
  {
    compact: true,
    loading: <Skeleton className="size-8 rounded-full" />,
  },
);
