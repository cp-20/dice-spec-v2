import type { SystemMessageParser, SystemStats } from '@/features/log-analysis/model';

import { normalizeParentheses, parseDiceList } from './normalize';
import { extractSkillNameFromMessage } from './skillName';

// match[1]: 目標値
// match[2]: ボーナス・ペナルティダイスの数
// match[3]: 生のダイス結果
// match[4]: ボーナス・ペナルティダイス適用後のダイス結果
// match[5]: ダイス結果の評価
const CoC7thDiceRollRegex = /\(1D100<=(\d+)\) ボーナス・ペナルティダイス\[(-?\d+)\] ＞ ([0-9, ]+) ＞ (\d+) ＞ (.+)$/;

export const CoC7thParser: SystemMessageParser = (message) => {
  const normalizedMessage = normalizeParentheses(message);
  const match = normalizedMessage.match(CoC7thDiceRollRegex);
  if (match === null) return null;

  const target = Number.parseInt(match[1], 10);
  // ボーナス・ペナルティダイスがある場合でも最初の結果を取る
  const bonus = Number(match[2]);
  const candidates = parseDiceList(match[3], Math.abs(bonus) + 1, 100);
  if (!candidates || candidates.some((value) => value % 10 !== candidates[0] % 10)) return null;
  const selected = candidates.reduce((best, value) => (bonus < 0 ? Math.max(best, value) : Math.min(best, value)));
  if (selected !== Number(match[4])) return null;
  const result = candidates[0];
  const evaluation = match[5];
  const skillName = extractSkillNameFromMessage(normalizedMessage);

  return {
    evaluation,
    results: [result],
    target,
    skillName,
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
