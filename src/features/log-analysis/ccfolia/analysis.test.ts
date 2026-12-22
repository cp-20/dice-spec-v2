import * as fc from 'fast-check';

import type { System } from '../model';
import { detectSystem } from './detector';
import { analyzeCcfoliaLog, prepareCcfoliaLog } from './index';
import { formatMessage } from './messageFormatter';
import { parseMessage } from './messageParser';
import { formatLogTabName } from './tabName';

const log = (message: string, character = '探索者', tab = '[main]') => ({ message, character, tab, color: null });

test('ソード・ワールド2.5の超成功を成功として数え、振り足しをすべて残す', () => {
  const message = 'S2D6@10+19>4 【探索】 (2D6@10+19>4) ＞ 26[5,5][5,5][2,4]+19 ＞ 45 ＞ 超成功';
  expect(parseMessage('SwordWorld2.5', message)).toEqual({
    results: [10, 10, 6],
    skillName: '探索',
    target: 4,
    evaluation: '超成功',
    evaluationStatus: 'success',
  });
});

// 当時の各エンジンの実出力。現行版だけを使う性質テストでは旧表記の互換性を検証できない。
test.each([
  ['3.2.0', 'nechronica', '3NC+1 (3R10+1[0]) ＞ [1,8,9]+1  ＞ 10[2,9,10] ＞ 成功', [1, 8, 9]],
  ['3.2.0', 'emoklore', '2DM<=6 (2DM<=6) ＞ [1, 7] ＞ 2 ＞ ダブル!', [1, 7]],
  ['3.4.0', 'nechronica', '3NC+1 (3NC+1) ＞ [2,4,6]+1 ＞ 7[3,5,7] ＞ 成功', [2, 4, 6]],
  ['3.4.0', 'CoC7th', 'CC(-1)<=50 (1D100<=50) ボーナス・ペナルティダイス[-1] ＞ 94, 14 ＞ 94 ＞ 失敗', [94]],
  ['3.5.0', 'emoklore', '2DM<=6 (2DM<=6) ＞ [9, 9] ＞ 0 ＞ 成功数0 失敗!', [9, 9]],
  ['3.5.0', 'CoC6th', 'CCB<=60 (1D100<=60) ＞ 82 ＞ 失敗', [82]],
  [
    '3.7.0',
    'shinobigami',
    '3SG+1>=5 (3SG+1@12#2>=5) ＞ [5,6,6] ＞ 12[6,6]+1 ＞ 13 ＞ スペシャル(【生命力】1点か変調一つを回復)',
    [12],
  ],
  ['3.7.0', 'SwordWorld2.5', 'K20+3 KeyNo.20c[10]+3 ＞ 2D:[6,4 1,4]=10,5 ＞ 8,3+3 ＞ 1回転 ＞ 14', [10, 5]],
] as const)('BCDice %sの%sの出力を認識し、補正前の出目を復元する', (_, system, message, expected) => {
  const input = [log(message)];
  expect(detectSystem(input)).toBe(system);
  expect(analyzeCcfoliaLog(system, input)[0]!.results[0]!.results).toEqual(expected);
});

const valid = '2DM<=7 調査 (2DM<=7) ＞ [1, 10] ＞ 1 ＞ 成功数1 成功';
const broken = valid.replace('[1, 10]', '[1, ]');
test('タブを切り替えても判定の順序、原文、各キャラの集計が元に戻り、過去の結果も変わらない', () => {
  const messages = [
    log(valid, '甲'),
    log('会話', '乙', '[info]'),
    log(broken, '甲', '[info]'),
    log(valid.replace('[1, 10]', '[2, 7]'), '乙', '[info]'),
    log(valid, '甲'),
  ];
  const summarize = prepareCcfoliaLog('emoklore', messages);
  const all = summarize();
  const sub = summarize(['[info]']);
  expect(sub.map(({ name }) => name)).toEqual([all[0]!.name, '乙']);
  expect(sub[0]!.results.map(({ results }) => results)).toEqual([[2, 7]]);
  expect(sub[0]!.results[0]!.fullStr).toBe('[情報] ' + messages[3]!.message);
  expect(summarize([])).toEqual([]);
  expect(summarize(['[main]'])[0]!.summary.diceRollCount).toBe(2);
  expect(all[0]!.results.map(({ results }) => results)).toEqual([
    [1, 10],
    [2, 7],
    [1, 10],
  ]);
  expect(summarize(['[info]', '[main]'])).toEqual(all);
});

test('壊れた行は自動判別にも集計にも含めず、同じ繰り返しの正しい判定を残す', () => {
  const repeated =
    'x3 2DM<=7 調査 #1 (2DM<=7) ＞ [1, 10] ＞ 1 ＞ 成功 #2 (2DM<=7) ＞ [1, ] ＞ 1 ＞ 成功 #3 (2DM<=7) ＞ [3, 9] ＞ 1 ＞ 成功';
  const input = [log('こんにちは'), log('HP : 10 → 9'), log('1D6 (1D6) ＞ 3'), log(broken), log(repeated)];
  expect(detectSystem([log(broken)])).toBeNull();
  expect(detectSystem(input)).toBe('emoklore');
  const [group, character] = analyzeCcfoliaLog('emoklore', input);
  expect(group!.results.map((result) => result.results)).toEqual([
    [1, 10],
    [3, 9],
  ]);
  expect(group!.summary).toMatchObject({ diceRollCount: 2, diceCount: 4, average: 5.75, successRate: 100 });
  expect(character!.summary).toEqual(group!.summary);
  expect(analyzeCcfoliaLog('emoklore', [log(broken)])).toEqual([]);
  expect(analyzeCcfoliaLog('emoklore', input, [])).toEqual([]);
});

test('空白の有無でダイス数が変わらず、出目の欠落、個数違い、範囲外を1回の判定ごとに除く', async () => {
  await fc.assert(
    fc.property(
      fc.array(fc.integer({ min: 1, max: 10 }), { minLength: 2, maxLength: 12 }),
      fc.constantFrom(',', ', ', ',  '),
      fc.constantFrom('', '0', '11', '1.5', '99', '-1', ' ', '不明'),
      fc.nat(),
      (values, separator, error, slot) => {
        const message = (dice: (number | string)[]) =>
          `(${values.length}DM<=6) ＞ [${dice.join(separator)}] ＞ 1 ＞ 成功数1 成功`;
        expect(parseMessage('emoklore', message(values))?.results).toEqual(values);
        const bad = [...values] as (number | string)[];
        bad[slot % values.length] = error;
        expect(parseMessage('emoklore', message(bad))).toBeNull();
        expect(parseMessage('emoklore', message(values.slice(1)))).toBeNull();
        const original = analyzeCcfoliaLog('emoklore', [log(valid)]);
        expect(analyzeCcfoliaLog('emoklore', [log(message(bad)), log(valid)])).toEqual(original);
      },
    ),
  );
});

test.each([
  ['CoC6th', '(1D100<=60) ＞ 101 ＞ 失敗'],
  ['CoC6th', '(1D100<=60) ＞ 0 ＞ 成功'],
  ['CoC6th', '(1D100<=60) ＞ 20 ＞ 未知'],
  ['CoC6th', '(1D100<=' + '9'.repeat(400) + ') ＞ 20 ＞ 成功'],
  ['CoC7th', '(1D100<=60) ボーナス・ペナルティダイス[0] ＞ 不明 ＞ 20 ＞ 成功'],
  ['CoC7th', '(1D100<=60) ボーナス・ペナルティダイス[1] ＞ 20, ＞ 20 ＞ 成功'],
  ['CoC7th', '(1D100<=60) ボーナス・ペナルティダイス[1] ＞ 20, 110 ＞ 20 ＞ 成功'],
  ['CoC7th', '(1D100<=60) ボーナス・ペナルティダイス[1] ＞ 20 ＞ 20 ＞ 成功'],
  ['CoC7th', '(1D100<=60) ボーナス・ペナルティダイス[0] ＞ 20 ＞ 200 ＞ 成功'],
  ['nechronica', '(2NC) ＞ [2,] ＞ 5[2,5] ＞ 失敗'],
  ['nechronica', '(2NC) ＞ [7] ＞ 7[7] ＞ 成功'],
  ['nechronica', '(1NC) ＞ [12] ＞ 12[12] ＞ 大成功'],
  ['CoC7th', '(1D100<=60) ボーナス・ペナルティダイス[1] ＞ 20, 80 ＞ 80 ＞ 失敗'],
  ['CoC7th', '(1D100<=60) ボーナス・ペナルティダイス[-1] ＞ 20, 80 ＞ 20 ＞ レギュラー成功'],
  ['CoC7th', '(1D100<=60) ボーナス・ペナルティダイス[1] ＞ 20, 81 ＞ 20 ＞ ハード成功'],
  ['nechronica', '(2NC) ＞ [5,7] ＞ 7[5,] ＞ 成功'],
  ['nechronica', '(2NC) ＞ [5,7] ＞ 7[7] ＞ 成功'],
  ['shinobigami', '(SG@12#2>=6) ＞ 6[0,6] ＞ 6 ＞ 成功'],
  ['shinobigami', '(SG@12#2>=6) ＞ 8[2,6] ＞ 8'],
  ['shinobigami', '(3SG@12#2>=6) ＞ 8[2,6] ＞ 8 ＞ 成功'],
  ['shinobigami', '(3SG@12#2>=6) ＞ [1,4,6] ＞ 5[1,4] ＞ 5 ＞ 失敗'],
  ['shinobigami', '(3SG@12#2>=6) ＞ [1,3,6] ＞ 9[4,5] ＞ 9 ＞ 成功'],
  ['shinobigami', '(SG@12#2>=6) ＞ 11[3,3] ＞ 11 ＞ 成功'],
  ['shinobigami', '(3SG@12#2>=6) ＞ [1,2,9] ＞ 8[2,6] ＞ 8 ＞ 成功'],
  ['SwordWorld2.5', 'KeyNo.20c[10] ＞ 2D:[2,'],
  ['SwordWorld2.5', 'KeyNo.20c[10] ＞ 2D:[2,8 5,6]=10,11'],
  ['SwordWorld2.5', 'KeyNo.20c[10] ＞ 2D:[12,3]'],
  ['SwordWorld2.5', 'KeyNo.20c[10] ＞ 2D:[0,0]'],
  ['SwordWorld2.5', '(2D6+2>=5)'],
  ['SwordWorld2.5', '(2D6+2D6>=15) ＞ 7[4,3] ＞ 7 ＞ 失敗'],
  ['SwordWorld2.5', '(2D6+3>=9) ＞ 6[2,4]+3'],
  ['SwordWorld2.5', '(2D6+3>=9) ＞ 6[2,4]+3 ＞ 9'],
  ['SwordWorld2.5', '(2D6@10) ＞ 11[6,5][1,'],
  ['SwordWorld2.5', 'KeyNo.20c[10] ＞ 2D:[2,3 6,6][1,]'],
  ['SwordWorld2.5', '(2D6) ＞ 7[2,3] ＞ 7'],
  ['SwordWorld2.5', '(2D6+2D3>7) ＞ 6[1,5]+5[2,3] ＞ 11 ＞ 成功'],
  ['SwordWorld2.5', '(2D60) ＞ 5[2,3] ＞ 5'],
  ['SwordWorld2.5', '(2D6) ＞ 5[2,3] ＞ 5 ＞ 未知'],
  ['SwordWorld2.5', '(2D6+2>=5) ＞ 5[2,3]+2 ＞ 7 ＞ 未知'],
  ['SwordWorld2.5', '(2D6) ＞ 6[0,6] ＞ 6'],
  ['SwordWorld2.5', '(2D6@10) ＞ 12[6,5][1,0] ＞ 12'],
] satisfies [System, string][])('%sの壊れた判定を部分的に採用しない %s', (system, line) => {
  expect(parseMessage(system, line)).toBeNull();
  expect(detectSystem([log(line)])).toBeNull();
});

test('標準タブ名だけを変換し、利用者が付けたタブ名やキャラ名はそのまま区別する', () => {
  expect(['info', '[main]', 'other', '[constructor]', '__proto__', '雑談2'].map(formatLogTabName)).toEqual([
    '情報',
    '[メイン]',
    '雑談',
    '[constructor]',
    '__proto__',
    '雑談2',
  ]);
  const input = [
    log(valid, '__proto__'),
    log(valid, '[ALL]'),
    log(valid, '__proto__', '[constructor]'),
    log(valid, 'constructor'),
  ];
  const [all, ...characters] = analyzeCcfoliaLog('emoklore', input);
  expect(all!.results.map((r) => r.fullStr)).toEqual(input.map((item) => formatLogTabName(item.tab) + ' ' + valid));
  expect(characters.map((c) => [c.name, c.summary.diceRollCount])).toEqual([
    ['__proto__', 2],
    ['[ALL]', 1],
    ['constructor', 1],
  ]);
  expect(new Set([all!, ...characters].map((item) => item.id)).size).toBe(4);
});

test('連続ロールの開始記号か判定結果がなければ1行のまま扱う', () => {
  for (const text of ['x2 CC<=60 #2 追記', 'sx3 SG #1', 'X1 一言']) expect(formatMessage(text)).toEqual([text]);
});

test('判定の並びと回数はタブ選択後も維持し、個人別に分けた出目の合計は全体と一致する', async () => {
  await fc.assert(
    fc.property(
      fc.array(
        fc.record({
          name: fc.constantFrom('アリス', '相棒', '__proto__', '[ALL]', '', 'A', '1'),
          tab: fc.constantFrom('[main]', '[info]'),
          value: fc.integer({ min: 1, max: 100 }),
        }),
        { minLength: 1, maxLength: 90 },
      ),
      fc.boolean(),
      (entries, allTabs) => {
        const tabs = allTabs ? undefined : [entries[0]!.tab];
        const expected = entries.filter(({ tab }) => !tabs || tabs.includes(tab));
        const input = entries.map(({ name, tab, value }) =>
          log(`CC<=50 (1D100<=50) ＞ ${value} ＞ ${value <= 50 ? '成功' : '失敗'}`, name, tab),
        );
        const summarize = prepareCcfoliaLog('CoC6th', input);
        const [group, ...people] = summarize(tabs);
        expect(summarize()[0]!.summary.diceRollCount).toBe(entries.length);
        expect(summarize(tabs)[0]).toEqual(group);
        expect(group!.results.flatMap((r) => r.results)).toEqual(expected.map((r) => r.value));
        expect(people.map((p) => p.name)).toEqual([...new Set(expected.map((r) => r.name))]);
        expect(people.reduce((n, p) => n + p.summary.diceCount, 0)).toBe(group!.summary.diceCount);
        for (const person of people) {
          const rolls = expected.filter(({ name }) => name === person.name);
          expect(person.results.flatMap((r) => r.results)).toEqual(rolls.map((r) => r.value));
          expect(person.summary.successRate).toBeCloseTo(
            (rolls.filter((r) => r.value <= 50).length * 100) / rolls.length,
          );
        }
      },
    ),
  );
});
