'use client';

import type { FC } from 'react';

import { loadOnDemand } from '@/shared/components/elements/loadOnDemand';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { useFirebaseAuth } from '@/shared/lib/firebase/useFirebaseAuth';

const AuthenticatedUserMenu = loadOnDemand(
  'ユーザーメニュー',
  () => import('./AuthenticatedUserMenu').then((mod) => mod.AuthenticatedUserMenu),
  { compact: true, loading: <Skeleton className="size-8 rounded-full" /> },
);

export const FirebaseAuthWidget: FC = () => {
  const { authUser, loading, signOut } = useFirebaseAuth();

  if (loading) {
    return <Skeleton className="size-8 rounded-full" />;
  }

  if (!authUser) {
    return null;
  }

  return <AuthenticatedUserMenu email={authUser.email} signOut={signOut} />;
};
