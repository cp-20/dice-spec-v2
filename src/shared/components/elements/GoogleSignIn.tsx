'use client';

import { useTransition } from 'react';
import { preinit } from 'react-dom';

import { CustomLink } from '@/shared/components/elements/CustomLink';
import { GoogleLogo } from '@/shared/components/elements/GoogleIcon';
import { toast } from '@/shared/components/ui/use-toast';
import { useFirebaseAuth } from '@/shared/lib/firebase/useFirebaseAuth';
import { cn } from '@/shared/lib/shadcn-utils';

export const GoogleSignIn = ({ fullWidth = false }: { fullWidth?: boolean }) => {
  const { authUser, loading, signInWithGoogle } = useFirebaseAuth();
  // Firebaseがポップアップに使うGoogle APIのローダーを、ログインできる画面で一度だけ準備する。
  if (!authUser && !loading) preinit('https://apis.google.com/js/api.js', { as: 'script' });

  const [pending, startLogin] = useTransition();
  const login = () =>
    startLogin(async () => {
      try {
        await signInWithGoogle();
      } catch {
        toast({
          title: 'ログインに失敗しました',
          description: '時間をおいて再度お試しください。',
          variant: 'destructive',
        });
      }
    });

  return (
    <>
      <button
        type="button"
        onClick={login}
        aria-busy={pending}
        disabled={loading || pending}
        className={cn(
          'flex items-center justify-center rounded-md border border-gray-300 bg-white text-sm font-medium text-gray-700 transition-colors hover:border-gray-400 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50',
          fullWidth ? 'w-full gap-3 px-5 py-3' : 'gap-2 px-4 py-2',
        )}
      >
        <GoogleLogo />
        <span>Google でログイン</span>
      </button>
      <p className="mx-auto px-2 text-center text-xs leading-relaxed text-balance text-slate-500">
        アカウントを作成すると、
        <CustomLink href="/terms" className="inline-block max-w-full underline underline-offset-2 hover:text-slate-700">
          利用規約
        </CustomLink>
        および
        <CustomLink
          href="/privacy-policy"
          className="inline-block max-w-full underline underline-offset-2 hover:text-slate-700"
        >
          プライバシー
          <wbr />
          ポリシー
        </CustomLink>
        に同意したものとみなされます。
      </p>
    </>
  );
};
