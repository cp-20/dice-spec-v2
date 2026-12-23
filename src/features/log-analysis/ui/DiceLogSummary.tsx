'use client';

import { IconChevronRight, IconCircleCheck, IconLock, IconSparkles } from '@tabler/icons-react';
import { atom, useAtomValue } from 'jotai';
import { useMemo, type FC } from 'react';

import { AccountReadError } from '@/features/account/AccountReadError';
import { accountAtom } from '@/features/account/accountStore';
import { SKILL_SUMMARY_PREVIEW_COUNT_FREE, type MessageParserResult } from '@/features/log-analysis/model';
import { ContainerSection } from '@/shared/components/elements/ContainerSection';
import { CustomLink } from '@/shared/components/elements/CustomLink';
import { buttonClass } from '@/shared/components/ui/button';
import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';
import { round } from '@/shared/lib/round';

type LogResult = Pick<MessageParserResult, 'evaluationStatus' | 'skillName' | 'target'>;

type SkillSummary = {
  skillName: string;
  minTarget: number;
  maxTarget: number;
  rollCount: number;
  successCount: number;
  successRate: number;
};

const summarizeBySkill = (results: LogResult[]): SkillSummary[] => {
  const map = new Map<string, Omit<SkillSummary, 'successRate'>>();
  const untaggedSkillName = '不明な技能';

  for (const result of results) {
    if (result.evaluationStatus === 'other') continue;

    const skillName = result.skillName ?? untaggedSkillName;
    const current = map.get(skillName);

    if (current === undefined) {
      map.set(skillName, {
        skillName,
        minTarget: result.target,
        maxTarget: result.target,
        rollCount: 1,
        successCount: result.evaluationStatus === 'success' ? 1 : 0,
      });
      continue;
    }

    current.minTarget = Math.min(current.minTarget, result.target);
    current.maxTarget = Math.max(current.maxTarget, result.target);
    current.rollCount += 1;
    if (result.evaluationStatus === 'success') current.successCount += 1;
  }

  return Array.from(map.values())
    .map((summary) => {
      return {
        ...summary,
        successRate: (summary.successCount / summary.rollCount) * 100,
      };
    })
    .sort((a, b) => {
      if (a.rollCount !== b.rollCount) return b.rollCount - a.rollCount;
      if (a.successRate !== b.successRate) return b.successRate - a.successRate;
      return a.skillName.localeCompare(b.skillName, 'ja');
    });
};

const formatTargetRange = (minTarget: number, maxTarget: number) => {
  if (minTarget === maxTarget) return `${minTarget}`;
  return `${minTarget}-${maxTarget}`;
};

interface DiceLogSummaryViewProps {
  results: LogResult[];
}

const skillAccessAtom = atom((get) => {
  const account = get(accountAtom);
  switch (account.status) {
    case 'ready':
      return account.me.plan === 'pro' ? 'all' : 'limited';
    case 'signedOut':
      return 'limited';
    case 'loading':
    case 'failed':
      return account.status;
  }
});

export const DiceLogSummaryView: FC<DiceLogSummaryViewProps> = ({ results }) => {
  const access = useAtomValue(skillAccessAtom);
  const summaries = useMemo(() => summarizeBySkill(results), [results]);
  const visibleSummaries = access === 'all' ? summaries : summaries.slice(0, SKILL_SUMMARY_PREVIEW_COUNT_FREE);
  const hiddenCount = summaries.length - visibleSummaries.length;
  const paywallEnabled = access === 'limited';

  return (
    <ContainerSection label="技能サマリー">
      {summaries.length > 0 ? (
        <div className="space-y-3">
          <div className="relative">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-600">
                    <th className="text-left py-2 pr-4 font-medium">技能</th>
                    <th className="text-right py-2 px-2 font-medium">技能値</th>
                    <th className="text-right py-2 pl-2 font-medium">成功率</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleSummaries.map((summary) => (
                    <tr key={summary.skillName} className="border-b border-slate-100 last:border-b-0">
                      <td className="py-2 pr-4 text-slate-900">
                        <div className="flex items-center gap-2">
                          <IconCircleCheck
                            className={summary.successCount > 0 ? 'size-4 text-emerald-600' : 'size-4 text-slate-300'}
                            aria-hidden
                          />
                          <span>{summary.skillName}</span>
                        </div>
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums text-slate-700">
                        {formatTargetRange(summary.minTarget, summary.maxTarget)}
                      </td>
                      <td className="py-2 pl-2 text-right tabular-nums text-lg font-semibold text-slate-900">
                        {round(summary.successRate, 1)}%{' '}
                        <span className="text-xs font-normal text-slate-500">
                          ({summary.successCount}/{summary.rollCount})
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {paywallEnabled && (
              <div
                className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-linear-to-b from-white/0 via-white/85 to-white"
                aria-hidden
              />
            )}

            {paywallEnabled && (
              <div className="absolute inset-x-0 bottom-0 z-10 px-3 pb-3">
                <div className="mx-auto max-w-xl rounded-md border border-blue-200 bg-blue-50/95 p-4 space-y-3 shadow-sm backdrop-blur-[1px]">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-blue-800 flex items-center gap-1.5">
                      <IconLock className="size-4" aria-hidden="true" />
                      <span>
                        {hiddenCount > 0
                          ? `ほか${hiddenCount}件の技能はPROプランで見られます`
                          : '技能サマリーはPROプランですべて見られます'}
                      </span>
                    </p>
                  </div>
                  <CustomLink
                    href="/pricing"
                    className={buttonClass({
                      className:
                        'w-full border border-blue-400 bg-blue-100 text-blue-700 hover:border-blue-500 hover:bg-blue-200 hover:text-blue-800',
                    })}
                    onClick={() =>
                      sendGoogleAnalyticsEvent('select_promotion', {
                        promotion_id: 'pro',
                        creative_slot: 'skill_summary',
                      })
                    }
                  >
                    <IconSparkles className="size-4" aria-hidden="true" />
                    <span>PROプランをはじめる</span>
                    <IconChevronRight className="size-4" aria-hidden="true" />
                  </CustomLink>
                </div>
              </div>
            )}
          </div>
          {access === 'failed' && hiddenCount > 0 && (
            <AccountReadError
              message={`アカウント情報を取得できないため、ほか${hiddenCount}件の技能を表示できません。`}
            />
          )}
        </div>
      ) : (
        <div className="text-sm text-slate-500">サマリー可能な技能ロールがありません</div>
      )}
    </ContainerSection>
  );
};
