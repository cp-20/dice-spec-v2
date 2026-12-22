import type { SystemMessageParser, SystemStats } from '@/features/log-analysis/model';

import { normalizeParentheses, parseDiceList } from './normalize';
import { extractSkillNameFromMessage } from './skillName';

const emokloreRegex = /\((\d+)DM<=(-?\d+)\) ＞ \[([0-9, ]+)\] ＞ (-?[0-9]+) ＞ (?:成功数(?:-?[0-9]+) )?(.+?)!?$/;

export const emokloreParser: SystemMessageParser = (message) => {
  const normalizedMessage = normalizeParentheses(message);
  const match = normalizedMessage.match(emokloreRegex);
  if (match === null) return null;

  const [, count, target, rolls, , evaluation] = match;
  const results = parseDiceList(rolls!, Number(count), 10);
  if (!results) return null;

  return {
    evaluation: evaluation!,
    results,
    target: Number(target),
    skillName: extractSkillNameFromMessage(normalizedMessage),
  };
};

export const emokloreSystemStats = {
  average: 5.5,
  variance: 8.25,
  better: 'low',
  pivots: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  evaluations: [
    { label: 'ファンブル', status: 'failure' },
    { label: '失敗', status: 'failure' },
    { label: '成功', status: 'success' },
    { label: 'ダブル', status: 'success' },
    { label: 'トリプル', status: 'success' },
    { label: 'ミラクル', status: 'success' },
    { label: 'カタストロフ', status: 'success' },
  ],
} satisfies SystemStats;
