import { Version } from 'bcdice';
import * as fc from 'fast-check';

import { loadGameSystem } from '@/shared/lib/bcdice/loader';

import type { System } from '../model';
import { analyzeCcfoliaLog } from './index';
import { parseMessage } from './messageParser';

const stress = import.meta.env.MODE === 'stress';
const commandRuns = stress ? 1_000 : 40;
const repeatRuns = stress ? 500 : 16;

const number = (min: number, max: number) => fc.integer({ min, max });
const bonus = (n: number) => (n > 0 ? `+${n}` : n < 0 ? String(n) : '');
const pairs = (dice: number[]) => Array.from({ length: dice.length / 2 }, (_, i) => dice[i * 2] + dice[i * 2 + 1]);
type Spec = {
  system: System;
  engine: string;
  commands: fc.Arbitrary<{ command: string; target: number }>;
  results: (dice: number[]) => number[];
  rating?: boolean;
};

// コマンドを生成し、表示文字列から復元した出目と成否をBCDice自身の構造化結果と照合する。
const specs: Spec[] = [
  {
    system: 'CoC6th',
    engine: 'Cthulhu',
    commands: fc
      .tuple(fc.constantFrom('CC', 'CCB'), number(1, 120))
      .map(([cmd, target]) => ({ command: `${cmd}<=${target}`, target })),
    results: (dice) => dice,
  },
  {
    system: 'CoC7th',
    engine: 'Cthulhu7th',
    commands: fc
      .tuple(number(-2, 2), number(1, 100))
      .map(([modifier, target]) => ({ command: `CC(${modifier})<=${target}`, target })),
    // 最初の十の位と全候補に共通する一の位を使う。00は100。
    results: (dice) => [(dice[0] % 10) * 10 + (dice.at(-1)! % 10) || 100],
  },
  {
    system: 'emoklore',
    engine: 'Emoklore',
    commands: fc
      .tuple(number(1, 10), number(0, 10))
      .map(([count, target]) => ({ command: `${count}DM<=${target}`, target })),
    results: (dice) => dice,
  },
  {
    system: 'shinobigami',
    engine: 'ShinobiGami',
    commands: fc
      .tuple(number(2, 6), number(-4, 4), number(2, 12))
      .map(([count, modifier, target]) => ({ command: `${count}SG${bonus(modifier)}>=${target}`, target })),
    results: (dice) => pairs(dice.toSorted((a, b) => b - a).slice(0, 2)),
  },
  {
    system: 'nechronica',
    engine: 'Nechronica',
    commands: fc
      .tuple(number(1, 6), fc.constantFrom('NA', 'NC'), number(-3, 3))
      .map(([count, type, modifier]) => ({ command: `${count}${type}${bonus(modifier)}`, target: 6 })),
    results: (dice) => dice.toSorted((a, b) => a - b),
  },
  {
    system: 'SwordWorld2.5',
    engine: 'SwordWorld2.5',
    commands: fc
      .tuple(
        number(-2, 20),
        number(2, 30),
        fc.oneof(
          fc.tuple(fc.constantFrom('', '+2D6'), fc.constantFrom('>=', '<=', '>', '<', '=', '<>')),
          fc.tuple(fc.constant('@10'), fc.constantFrom('>=', '>')),
        ),
      )
      .map(([modifier, target, [extra, op]]) => ({ command: `2D6${extra}${bonus(modifier)}${op}${target}`, target })),
    results: pairs,
  },
  {
    system: 'SwordWorld2.5',
    engine: 'SwordWorld2.5',
    commands: fc
      .tuple(number(0, 100), number(7, 12), number(0, 15))
      .map(([key, crit, modifier]) => ({ command: `K${key}[${crit}]${bonus(modifier)}`, target: -1 })),
    results: pairs,
    rating: true,
  },
];
for (const { engine, system, commands, results, rating } of specs) {
  test(`BCDice ${Version} ${engine}の${rating ? '威力表' : '判定'}から出目、目標値、成否、技能を復元する (${commandRuns}例)`, async () => {
    const game = await loadGameSystem(engine);
    await fc.assert(
      fc.property(commands, fc.boolean(), ({ command, target }, secret) => {
        const input = (secret ? 'S' : '') + command;
        const result = game.eval(input);
        expect(result, input).not.toBeNull();
        const { text, rands, success, failure } = result!;
        const message = input + ' 【探索】 ' + text;
        const values = results(rands.map(([value]) => value));
        const status = rating ? 'other' : success ? 'success' : failure ? 'failure' : 'other';
        // エンジンの乱数は固定しない。失敗した出力をそのまま再現用の例にできるようにする。
        expect(parseMessage(system, message), JSON.stringify({ message, rands, success, failure })).toMatchObject({
          results: values,
          target,
          skillName: '探索',
          evaluationStatus: status,
        });
      }),
      { numRuns: commandRuns, endOnFailure: true },
    );
  });
}

test.each([
  ['CoC6th', 'CCB<=40-5', 35],
  ['CoC7th', 'CC(+3)<=50', 50],
  ['CoC7th', 'CC(-5)<=15', 15],
  ['emoklore', '2DM<=5-8', -3],
  ['shinobigami', 'SG>=3-5', -2],
  ['nechronica', '3NA-2', 6],
  ['SwordWorld2.5', '2D6+2D6>=15', 15],
] as const)('BCDiceの %s %s の結果だけでも補正と成否を読み、結果を技能名にしない', async (system, command, target) => {
  const { engine, results } = specs.find((spec) => spec.system === system && !spec.rating)!;
  const game = await loadGameSystem(engine);
  const { text, rands, success, failure } = game.eval(command)!;
  expect(parseMessage(system, text), text).toMatchObject({
    results: results(rands.map(([value]) => value)),
    target,
    evaluationStatus: success ? 'success' : failure ? 'failure' : 'other',
    skillName: null,
  });
});

test(`繰り返し判定は本物の出力を出目順に復元し、混在する会話と汎用ロールは集計しない (${repeatRuns}例)`, async () => {
  const game = await loadGameSystem('Cthulhu');
  await fc.assert(
    fc.property(number(2, 10), number(1, 99), fc.boolean(), (count, target, secret) => {
      const cmd = `${secret ? 'S' : ''}X${count} CCB<=${target}`;
      const { text, rands } = game.eval(cmd)!;
      const input = ['会話', 'HP : 10 → 9', '1D6 ' + game.eval('1D6')!.text, cmd + ' 【調査】 ' + text];
      const [group, participant] = analyzeCcfoliaLog(
        'CoC6th',
        input.map((message) => ({ tab: '[main]', character: '甲', color: null, message })),
      );
      const values = rands.map(([value]) => value);
      expect(
        group.results.map((roll) => roll.results[0]),
        text,
      ).toEqual(values);
      expect(group.summary.diceRollCount).toBe(count);
      expect(group.summary.average).toBe(values.reduce((a, b) => a + b, 0) / count);
      expect(participant.summary).toEqual(group.summary);
    }),
    { numRuns: repeatRuns, endOnFailure: true },
  );
});
