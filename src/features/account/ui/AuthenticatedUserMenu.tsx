'use client';

import { IconLogout, IconUser, IconUserCircle } from '@tabler/icons-react';
import { useAtomValue } from 'jotai';
import { type FC, useRef, useTransition } from 'react';

import { accountAtom } from '@/features/account/accountStore';
import { formatDisplayName } from '@/features/account/displayName';
import { CustomLink } from '@/shared/components/elements/CustomLink';
import { Button, buttonClass } from '@/shared/components/ui/button';
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from '@/shared/components/ui/popover';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { toast } from '@/shared/components/ui/use-toast';

type AuthenticatedUserMenuProps = {
  email: string | null;
  signOut: () => Promise<void>;
};

export const AuthenticatedUserMenu: FC<AuthenticatedUserMenuProps> = ({ email, signOut }) => {
  const account = useAtomValue(accountAtom);
  const [signingOut, startSignOut] = useTransition();
  const profileLink = useRef<HTMLAnchorElement>(null);

  if (account.status === 'loading') {
    return <Skeleton className="size-8 rounded-full" />;
  }
  const me = account.status === 'ready' ? account.me : undefined;

  const handleSignOut = () =>
    startSignOut(async () => {
      try {
        await signOut();
      } catch {
        toast({
          title: 'ログアウトできませんでした',
          description: '時間をおいてもう一度お試しください。',
          variant: 'destructive',
        });
      }
    });

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="relative size-8 overflow-hidden rounded-full border-2 border-slate-300 transition-colors hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-400 focus:ring-offset-2"
          aria-label="ユーザーメニュー"
        >
          {me?.avatarUrl ? (
            // oxlint-disable-next-line nextjs/no-img-element -- 保存済みのアバターをStorageのURLから直接表示する。
            <img src={me.avatarUrl} alt="" className="size-full object-cover" width={32} height={32} />
          ) : (
            <div className="flex size-full items-center justify-center bg-slate-200">
              <IconUserCircle className="size-6 text-slate-500" />
            </div>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="w-64 p-0"
        align="end"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          profileLink.current?.focus();
        }}
      >
        <div className="space-y-1 p-2">
          <div className="flex items-center gap-3 border-b pb-3 px-2">
            <div className="relative size-10 overflow-hidden rounded-full">
              {me?.avatarUrl ? (
                // oxlint-disable-next-line nextjs/no-img-element -- 保存済みのアバターをStorageのURLから直接表示する。
                <img src={me.avatarUrl} alt="" className="size-full object-cover" width={40} height={40} />
              ) : (
                <div className="flex size-full items-center justify-center bg-slate-200">
                  <IconUserCircle className="size-8 text-slate-500" />
                </div>
              )}
            </div>
            <div className="flex-1 overflow-hidden">
              <div className="truncate text-sm font-semibold text-slate-900">{formatDisplayName(me?.name ?? '')}</div>
              <div className="truncate text-xs text-slate-500">{email}</div>
            </div>
          </div>

          <PopoverClose asChild>
            <CustomLink
              ref={profileLink}
              href="/profile"
              className={buttonClass({ variant: 'ghost', size: 'sm', className: 'w-full justify-start' })}
            >
              <IconUser className="size-4" />
              <span>プロフィール</span>
            </CustomLink>
          </PopoverClose>

          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start text-red-600 hover:bg-red-50 hover:text-red-600"
            onClick={handleSignOut}
            disabled={signingOut}
          >
            <IconLogout className="size-4" />
            <span>ログアウト</span>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
};
