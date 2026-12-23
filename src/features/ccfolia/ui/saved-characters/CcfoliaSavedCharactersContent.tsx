'use client';

import { IconLoader2 } from '@tabler/icons-react';
import { useAtomValue, useSetAtom } from 'jotai';
import type { FC } from 'react';

import { AccountReadError } from '@/features/account/AccountReadError';
import { accountAtom } from '@/features/account/accountStore';
import { CCFOLIA_CHARACTER_SAVE_LIMIT_FREE } from '@/features/ccfolia/model';
import { CustomLink } from '@/shared/components/elements/CustomLink';
import { Button } from '@/shared/components/ui/button';
import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';

import { CcfoliaSavedCharacterGrid } from './CcfoliaSavedCharacterGrid';
import { CcfoliaSavedCharactersAlert } from './CcfoliaSavedCharactersAlert';
import {
  freeLimitReachedAtom,
  loadMoreCharactersAtom,
  freeSavedCharacterCountAtom,
  savedCharactersAtom,
  selectedCharacterQueryAtom,
} from './savedCharacters';

export const CcfoliaSavedCharactersContent: FC = () => {
  const characters = useAtomValue(savedCharactersAtom);
  const selectedCharacter = useAtomValue(selectedCharacterQueryAtom);
  const accountFailed = useAtomValue(accountAtom).status === 'failed';
  const freeSavedCount = useAtomValue(freeSavedCharacterCountAtom);
  const limitReached = useAtomValue(freeLimitReachedAtom);
  const loadMoreCharacters = useSetAtom(loadMoreCharactersAtom);

  return (
    <div className="space-y-3">
      <CcfoliaSavedCharacterGrid />
      {characters.hasMore && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-auto min-h-9 w-full whitespace-normal wrap-anywhere"
          onClick={() => void loadMoreCharacters()}
          disabled={characters.loadingMore}
        >
          {characters.loadingMore && <IconLoader2 className="size-4 animate-spin" />}
          {characters.loadingMore ? '読み込み中…' : '保存済みキャラクターをさらに読み込む'}
        </Button>
      )}
      <CcfoliaSavedCharactersAlert />
      {(characters.error || selectedCharacter.error) && (
        <p role="alert" className="text-sm text-destructive">
          保存済みキャラクターを読み込めませんでした
        </p>
      )}
      {accountFailed && <AccountReadError message="アカウント情報を取得できないため、新しく保存できません。" />}
      <div className="flex justify-end">
        {freeSavedCount !== null && (
          <p className="text-xs text-muted-foreground">
            {`${freeSavedCount} / ${CCFOLIA_CHARACTER_SAVE_LIMIT_FREE}件保存中`}
            {limitReached && (
              <>
                {' · '}
                PROプランなら保存件数は無制限です。{' '}
                <CustomLink
                  className="font-medium text-foreground underline underline-offset-4"
                  href="/pricing"
                  onClick={() =>
                    sendGoogleAnalyticsEvent('select_promotion', {
                      promotion_id: 'pro',
                      creative_slot: 'ccfolia_save_limit',
                    })
                  }
                >
                  PROプランを見る
                </CustomLink>
              </>
            )}
          </p>
        )}
      </div>
    </div>
  );
};
