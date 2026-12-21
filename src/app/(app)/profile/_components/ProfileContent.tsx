'use client';

import { useSetAtom } from 'jotai';

import { ContainerSection } from '@/app/(app)/_components/ContainerSection';
import { retryAccountAtom, useMeStore } from '@/features/account/firebase/accountStore';
import { loadOnDemand } from '@/shared/components/elements/loadOnDemand';
import { Button } from '@/shared/components/ui/button';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { useFirebaseAuth } from '@/shared/lib/firebase/useFirebaseAuth';

import { PricingCards } from './PricingCards';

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
      <ContainerSection>
        {/* 有料機能の案内から来た未ログインのユーザーにも、プランの内容とログイン導線を同時に示す */}
        <div className="flex flex-col items-center py-8 gap-8">
          <div className="text-center text-slate-600">
            ログインするとアカウント情報の確認やPROプランの登録ができます
          </div>
          <PricingCards />
        </div>
      </ContainerSection>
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
