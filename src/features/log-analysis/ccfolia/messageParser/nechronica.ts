import type { SystemMessageParser, SystemStats } from '@/features/log-analysis/model';

import { normalizeParentheses, parseDiceList } from './normalize';
import { extractSkillNameFromMessage } from './skillName';

// match[1]: ダイス数 (省略時は1)
// match[2]: ダイス結果
// match[3]: 評価
const nechronicaRegex =
  /\((\d*)(?:N[CA](?:[+-]\d+)?|R10(?:[+-]\d+)*(?:\[[01]\])?)\) +[＞→] +\[([0-9,、 ]+)\](?:[+-]\d+)* +[＞→] +-?\d+\[(-?\d+(?: *[,、] *-?\d+)*)\] +[＞→] +(大成功|成功|失敗|大失敗)(?: +[＞→] +.+)?$/;

export const nechronicaParser: SystemMessageParser = (message) => {
  const normalizedMessage = normalizeParentheses(message);
  const match = normalizedMessage.match(nechronicaRegex);
  if (match === null) return null;

  const results = parseDiceList(match[2], Number(match[1] || 1), 10);
  if (!results || match[3].split(/[,、]/u).length !== results.length) return null;
  const evaluation = match[4];
  const skillName = extractSkillNameFromMessage(normalizedMessage);

  return {
    evaluation,
    results,
    target: 6,
    skillName,
  };
};

export const nechronicaSystemStats = {
  average: 5.5,
  variance: 8.25,
  better: 'high',
  pivots: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  evaluations: [
    { label: '大失敗', status: 'failure' },
    { label: '失敗', status: 'failure' },
    { label: '成功', status: 'success' },
    { label: '大成功', status: 'success' },
  ],
} satisfies SystemStats;
