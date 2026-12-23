'use client';

import { useAtomValue } from 'jotai';

import { AccountReadError } from '@/features/account/AccountReadError';
import { accountAtom } from '@/features/account/accountStore';
import { ContainerSection } from '@/shared/components/elements/ContainerSection';
import { CustomLink } from '@/shared/components/elements/CustomLink';
import { GoogleSignIn } from '@/shared/components/elements/GoogleSignIn';
import { loadOnDemand } from '@/shared/components/elements/loadOnDemand';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { authUserAtom } from '@/shared/lib/firebase/useFirebaseAuth';

const loadingProfile = (
  <ContainerSection>
    <Skeleton className="h-40 w-full" />
  </ContainerSection>
);

const AuthenticatedProfile = loadOnDemand(
  'プロフィール',
  () => import('./ui/AuthenticatedProfile').then((mod) => mod.AuthenticatedProfile),
  { loading: loadingProfile },
);

export const ProfileContent = () => {
  const email = useAtomValue(authUserAtom)?.email ?? '';
  const account = useAtomValue(accountAtom);

  switch (account.status) {
    case 'loading':
      return loadingProfile;
    case 'signedOut':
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
    case 'failed':
      return (
        <ContainerSection>
          <AccountReadError message="アカウント情報を表示できません。" />
        </ContainerSection>
      );
    case 'ready':
      return <AuthenticatedProfile key={account.me.id} me={account.me} email={email} />;
  }
};
