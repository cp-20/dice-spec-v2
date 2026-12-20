import type { SystemMessageParser, SystemStats } from '@/features/log-analysis/model';

import { normalizeParentheses } from './normalize';
import { extractSkillNameFromMessage } from './skillName';

// 振り足しは合計の後ろに複数の組を連ねる。別々の2D6には組ごとの合計が付く。
const parseDicePairs = (segment: string, expectedGroups: number): number[] | null => {
  let groups = 0;
  const pairs: number[] = [];
  for (const [, sum, dice] of segment.matchAll(/(\d+)((?:\[[1-6],[1-6]\])+)/gu)) {
    groups++;
    let total = 0;
    for (const [, a, b] of dice.matchAll(/\[(\d),(\d)\]/gu)) {
      const value = Number(a) + Number(b);
      pairs.push(value);
      total += value;
    }
    if (total !== Number(sum)) return null;
  }
  if (
    groups !== expectedGroups ||
    segment.split('[').length !== pairs.length + 1 ||
    segment.split(']').length !== pairs.length + 1
  )
    return null;
  return pairs;
};

const parseRatingDicePairs = (segment: string): number[] | null => {
  const diceList = segment.match(/^2D:\[([1-6],[1-6](?: +[1-6],[1-6])*)\](?:=[^[\]]+)?$/u)?.[1];
  if (!diceList) return null;
  return diceList.split(/ +/u).map((pair) => Number(pair[0]) + Number(pair[2]));
};

const parseTarget = (commandSegment: string) => {
  const match = commandSegment.match(/(?:>=|<=|<>|>|<|=)(-?\d+)\)\s*$/u);
  return match === null ? undefined : Number.parseInt(match[1], 10);
};

const parseRatingMessage: SystemMessageParser = (message) => {
  const segments = message.split(/\s*＞\s*/u);
  const commandSegmentIndex = segments.findIndex((segment) => segment.includes('KeyNo.'));
  if (commandSegmentIndex === -1) return null;

  const commandSegment = segments[commandSegmentIndex];
  const resultSegment = segments[commandSegmentIndex + 1];
  if (resultSegment === undefined || !resultSegment.startsWith('2D:[')) return null;

  const results = parseRatingDicePairs(resultSegment);
  if (!results) return null;

  const outputMarkerIndex = commandSegment.indexOf('KeyNo.');
  const command = commandSegment.slice(0, outputMarkerIndex).trim();

  return {
    // 威力表の「自動的失敗」は行為判定の失敗ではないため、成功率に含めない。
    evaluation: '',
    results,
    target: -1,
    skillName: command === '' ? null : extractSkillNameFromMessage(command),
  };
};

const parseCheckMessage: SystemMessageParser = (message) => {
  const segments = message.split(/\s*＞\s*/u);
  const commandSegmentIndex = segments.findIndex((segment) => segment.includes('(2D6'));
  if (commandSegmentIndex === -1) return null;

  const commandSegment = segments[commandSegmentIndex];
  const resultSegment = segments[commandSegmentIndex + 1];
  if (resultSegment === undefined) return null;

  const expression = commandSegment.slice(commandSegment.indexOf('(2D6'));
  const dice = Array.from(expression.matchAll(/\d+D\d+/gu));
  if (dice.some(([token]) => token !== '2D6')) return null;

  const results = parseDicePairs(resultSegment, dice.length);
  if (!results) return null;
  const [, , total, evaluation = ''] = segments.slice(commandSegmentIndex);
  if (!/^-?\d+(?:\.\d+)?$/u.test(total)) return null;
  const target = parseTarget(commandSegment);
  if (target !== undefined && !evaluation) return null;
  if (evaluation && !swordWorld25SystemStats.evaluations.some((entry) => entry.label === evaluation)) return null;

  return {
    evaluation,
    results,
    target: target ?? -1,
    skillName: extractSkillNameFromMessage(commandSegment),
  };
};

export const swordWorld25Parser: SystemMessageParser = (message) => {
  const normalizedMessage = normalizeParentheses(message);
  return parseRatingMessage(normalizedMessage) ?? parseCheckMessage(normalizedMessage);
};

// 通常の2D6は他システムでも使われる。自動検出ではSW2.5固有の威力表出力だけを根拠にする。
export const isSwordWorld25Message = (message: string): boolean =>
  parseRatingMessage(normalizeParentheses(message)) !== null;

export const swordWorld25SystemStats = {
  average: 7,
  variance: 35 / 6,
  better: 'high',
  pivots: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
  evaluations: [
    { label: '自動的失敗', status: 'failure' },
    { label: '失敗', status: 'failure' },
    { label: '成功', status: 'success' },
    { label: '超成功', status: 'success' },
    { label: '自動的成功', status: 'success' },
  ],
} satisfies SystemStats;
