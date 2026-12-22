import type { SystemMessageParser, SystemStats } from '@/features/log-analysis/model';

import { normalizeParentheses, parseDiceList } from './normalize';
import { extractSkillNameFromMessage } from './skillName';

// 3個以上の判定では候補全体と、採用された2個の両方が出力される。
const shinobigamiRegex =
  /\((\d*)SG(?:[+-]\d+)?@\d+#\d+(?:>=(-?\d+))?\)(?: ＞ \[([\d, ]+)\])? ＞ (\d+)\[([\d, ]+)\](?:[+-]\d+)? ＞ -?\d+(?: ＞ (.+?)(?:\(.+\))?)?$/;

export const shinobigamiParser: SystemMessageParser = (message) => {
  const normalizedMessage = normalizeParentheses(message);
  const match = normalizedMessage.match(shinobigamiRegex);
  if (match === null) return null;

  const [, countText, targetText, pool, sum, chosen, label] = match;
  if (targetText !== undefined && !label) return null;
  const count = Number(countText || 2);
  const pair = parseDiceList(chosen!, 2, 6);
  if (!pair || pair[0]! + pair[1]! !== Number(sum)) return null;
  if (pool !== undefined) {
    const all = parseDiceList(pool, count, 6);
    if (!all || count < 3) return null;
    const top = all.sort((a, b) => b - a);
    if (top[0] !== Math.max(...pair) || top[1] !== Math.min(...pair)) return null;
  } else if (count !== 2) return null;
  const results = [Number(sum)];
  const target = targetText === undefined ? -1 : Number(targetText);
  const evaluation = label ?? '';
  const skillName = extractSkillNameFromMessage(normalizedMessage);

  return {
    evaluation,
    results,
    target,
    skillName,
  };
};

export const shinobigamiSystemStats = {
  average: 7,
  variance: 5.833333333333333,
  better: 'high',
  pivots: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
  evaluations: [
    { label: 'ファンブル', status: 'failure' },
    { label: '失敗', status: 'failure' },
    { label: '成功', status: 'success' },
    { label: 'スペシャル', status: 'success' },
  ],
} satisfies SystemStats;
