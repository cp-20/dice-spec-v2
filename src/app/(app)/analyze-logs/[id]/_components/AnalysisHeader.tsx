import { IconChevronLeft, IconEdit, IconTimeline, IconTrash } from '@tabler/icons-react';
import { useAtomValue } from 'jotai';
import type { FC } from 'react';

import { PageTitle } from '@/app/(app)/_components/PageTitle';
import type { AnalysisDocument } from '@/features/log-analysis/firebase/schema';
import { formatDisplayName } from '@/features/user/displayName';
import { CustomLink } from '@/shared/components/elements/CustomLink';
import { UserAvatar } from '@/shared/components/elements/UserAvatar';
import { Button } from '@/shared/components/ui/button';
import { Skeleton } from '@/shared/components/ui/skeleton';

import { currentAnalysisAtom, isOwnerAtom, systemNameAtom } from './atoms';
import { useDeleteAnalysisDialog } from './useDeleteAnalysisDialog';
import { useEditAnalysisDialog } from './useEditAnalysisDialog';

export const AnalysisHeader: FC = () => {
  const { analysis, loading } = useAtomValue(currentAnalysisAtom);
  const isOwner = useAtomValue(isOwnerAtom);
  const systemName = useAtomValue(systemNameAtom);
  return (
    <div className="space-y-2">
      <div>
        <CustomLink href="/analyze-logs/list">
          <span className="inline-flex items-center gap-2 text-sm text-slate-500 hover:underline">
            <IconChevronLeft className="size-4" />
            解析一覧に戻る
          </span>
        </CustomLink>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {loading ? (
          <div className="min-w-0 flex-1 basis-80 space-y-2">
            <Skeleton className="h-10 w-3/4" />
            <Skeleton className="h-5 w-1/2" />
          </div>
        ) : (
          analysis && (
            <>
              <div className="min-w-0 flex-1 basis-80 space-y-2">
                <PageTitle icon={IconTimeline}>{analysis.title}</PageTitle>
                <div className="text-sm text-slate-600">{systemName}</div>
              </div>

              <div className="flex min-w-0 items-center gap-2 text-sm text-slate-600">
                <UserAvatar avatarUrl={analysis.owner.avatarUrl} size={24} />
                <span className="min-w-0 wrap-anywhere">{formatDisplayName(analysis.owner.name)}</span>
              </div>

              {isOwner && <AnalysisActions key={analysis.id} analysis={analysis} />}
            </>
          )
        )}
      </div>
    </div>
  );
};

// 所有者が変わったらダイアログと編集中の値を破棄する。
export const AnalysisActions = ({ analysis }: { analysis: AnalysisDocument }) => {
  const editDialog = useEditAnalysisDialog(analysis);
  const deleteDialog = useDeleteAnalysisDialog(analysis.id);
  const busy = editDialog.updating || deleteDialog.deleting;
  return (
    <div className="flex flex-wrap gap-2">
      {editDialog.render(
        <Button variant="outline" size="sm" disabled={busy}>
          <IconEdit className="size-4" />
          編集
        </Button>,
      )}
      {deleteDialog.render(
        <Button variant="outline" size="sm" disabled={busy}>
          <IconTrash className="size-4" />
          削除
        </Button>,
      )}
    </div>
  );
};
