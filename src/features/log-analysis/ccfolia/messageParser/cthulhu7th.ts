import type { SystemMessageParser, SystemStats } from '@/features/log-analysis/model';

import { normalizeParentheses, parseDiceList } from './normalize';
import { extractSkillNameFromMessage } from './skillName';

const CoC7thDiceRollRegex = /\(1D100<=(\d+)\) ボーナス・ペナルティダイス\[(-?\d+)\] ＞ ([0-9, ]+) ＞ (\d+) ＞ (.+)$/;

export const CoC7thParser: SystemMessageParser = (message) => {
  const normalizedMessage = normalizeParentheses(message);
  const match = normalizedMessage.match(CoC7thDiceRollRegex);
  if (match === null) return null;

  const [, target, bonusDice, rolls, applied, evaluation] = match;
  const bonus = Number(bonusDice);
  const [first, ...rest] = parseDiceList(rolls!, Math.abs(bonus) + 1, 100) ?? [];
  if (first === undefined || rest.some((value) => value % 10 !== first % 10)) return null;
  const selected = rest.reduce((best, value) => (bonus < 0 ? Math.max(best, value) : Math.min(best, value)), first);
  if (selected !== Number(applied)) return null;

  return {
    evaluation: evaluation!,
    results: [first],
    target: Number(target),
    skillName: extractSkillNameFromMessage(normalizedMessage),
  };
};

export const CoC7thSystemStats = {
  average: 50.5,
  variance: 833.25,
  better: 'low',
  pivots: [1, 11, 21, 31, 41, 51, 61, 71, 81, 91, 101],
  evaluations: [
    { label: 'ファンブル', status: 'failure' },
    { label: '失敗', status: 'failure' },
    { label: 'レギュラー成功', status: 'success' },
    // CCでは「成功」は出ないが、1d100<=??では出る可能性がある
    { label: '成功', status: 'success' },
    { label: 'ハード成功', status: 'success' },
    { label: 'イクストリーム成功', status: 'success' },
    { label: 'クリティカル', status: 'success' },
  ],
} satisfies SystemStats;
