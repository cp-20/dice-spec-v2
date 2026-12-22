import type { FC } from 'react';

import { formatDisplayName } from '@/features/account/displayName';
import type { AnalysisDocument } from '@/features/log-analysis/firebase/schema';
import { systemNames } from '@/features/log-analysis/model';
import { CustomLink } from '@/shared/components/elements/CustomLink';
import { UserAvatar } from '@/shared/components/elements/UserAvatar';
import { round } from '@/shared/lib/round';

interface AnalysisCardProps {
  analysis: AnalysisDocument;
  deviationScore?: number;
}

export const AnalysisCard: FC<AnalysisCardProps> = ({ analysis, deviationScore = analysis.primaryDeviationScore }) => {
  const systemName = systemNames[analysis.systemId];

  return (
    <CustomLink href={`/analyze-logs/${analysis.id}`}>
      <div className="rounded-md border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300 hover:bg-slate-50">
        <div className="flex items-stretch gap-4">
          <div className="min-w-0 flex-1 space-y-3">
            <div>
              <h3 className="line-clamp-1 text-lg font-semibold text-slate-900">{analysis.title}</h3>
              <div className="mt-1 flex items-center gap-2 text-sm text-slate-500">
                <span>{systemName}</span>
              </div>
            </div>

            <div className="flex items-center gap-3 text-xs text-slate-400">
              <div>
                {analysis.sessionDate
                  .toDate()
                  .toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })}
              </div>

              <div className="flex items-center gap-1.5">
                <UserAvatar avatarUrl={analysis.owner.avatarUrl} size={16} />
                <span>{formatDisplayName(analysis.owner.name)}</span>
              </div>
            </div>
          </div>

          <div className="flex w-24 shrink-0 flex-col items-end justify-center text-right">
            <div className="text-[10px] leading-none text-slate-500">ダイス偏差値</div>
            <div className="mt-1 text-4xl font-bold leading-none tracking-tight text-slate-900">
              {round(deviationScore, 1)}
            </div>
          </div>
        </div>
      </div>
    </CustomLink>
  );
};
