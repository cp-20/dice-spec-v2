'use client';

import { type FC, useTransition } from 'react';
import { preinit } from 'react-dom';

import { GoogleLogo } from '@/shared/components/elements/GoogleIcon';
import { toast } from '@/shared/components/ui/use-toast';
import { useFirebaseAuth } from '@/shared/lib/firebase/useFirebaseAuth';
import { cn } from '@/shared/lib/shadcn-utils';

type GoogleSignInButtonProps = {
  size?: 'sm' | 'md' | 'lg';
  fullWidth?: boolean;
};

export const GoogleSignInButton: FC<GoogleSignInButtonProps> = ({ size = 'md', fullWidth = false }) => {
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

  const sizeClasses = {
    sm: 'px-3 py-1.5 text-xs gap-2',
    md: 'px-4 py-2 text-sm gap-2',
    lg: 'px-5 py-3 text-sm gap-3',
  };

  return (
    <button
      type="button"
      onClick={login}
      aria-busy={pending}
      disabled={loading || pending}
      className={cn(
        'flex items-center justify-center rounded-md border border-gray-300 bg-white font-medium text-gray-700 transition-colors hover:border-gray-400 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50',
        sizeClasses[size],
        fullWidth && 'w-full',
      )}
    >
      <GoogleLogo />
      <span>Google でログイン</span>
    </button>
  );
};
