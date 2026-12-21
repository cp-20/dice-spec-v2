'use client';

import { useSetAtom } from 'jotai';

import { ContainerSection } from '@/app/(app)/_components/ContainerSection';
import { retryAccountAtom, useMeStore } from '@/features/account/firebase/accountStore';
import { CustomLink } from '@/shared/components/elements/CustomLink';
import { GoogleSignIn } from '@/shared/components/elements/GoogleSignIn';
import { loadOnDemand } from '@/shared/components/elements/loadOnDemand';
import { Button } from '@/shared/components/ui/button';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { useFirebaseAuth } from '@/shared/lib/firebase/useFirebaseAuth';

const loadingProfile = (
  <ContainerSection>
    <Skeleton className="h-40 w-full" />
  </ContainerSection>
);

const AuthenticatedProfile = loadOnDemand(
  'プロフィール',
  () => import('./AuthenticatedProfile').then((mod) => mod.AuthenticatedProfile),
  { loading: loadingProfile },
);

export const ProfileContent = () => {
  const { authUser, loading } = useFirebaseAuth();
  const { me, meLoading } = useMeStore();
  const retry = useSetAtom(retryAccountAtom);

  // 認証状態が確定するまでは、ログイン済みのユーザーにログイン案内を見せない。
  if (loading || (authUser && meLoading)) return loadingProfile;

  if (!authUser) {
    return (
      <div className="mx-auto flex w-full max-w-sm flex-col items-center gap-3 py-4">
        <GoogleSignIn fullWidth />
        <CustomLink
          href="/pricing"
          className="inline-flex min-h-11 items-center text-sm font-medium text-blue-700 underline underline-offset-4 hover:text-blue-900"
        >
          PROプランを見る
        </CustomLink>
      </div>
    );
  }

  if (!me || me.id !== authUser.uid) {
    return (
      <ContainerSection className="space-y-4">
        <p role="alert">アカウント情報を表示できません。</p>
        <Button variant="outline" onClick={retry}>
          再試行
        </Button>
      </ContainerSection>
    );
  }

  return <AuthenticatedProfile key={authUser.uid} me={me} email={authUser.email ?? ''} />;
};
