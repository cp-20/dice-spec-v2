import * as fc from 'fast-check';

import { mergeStructuredLogs, type StructuredLog } from './structuredLog';

test('同時刻でもチャンネル・話者・本文のどれかが違えば、別ファイルから逆順で取り込んでも1件ずつ残す', () => {
  const first = { createdAt: 0, channel: 'a:b', tab: '[相談]', character: 'c', message: '1d6 ＞ 5', color: null };
  const rows = [
    first,
    { ...first, channel: 'a' },
    { ...first, channel: 'a', character: 'b:c' },
    { ...first, character: 'd' },
    { ...first, message: '1d6 ＞ 6' },
  ];
  expect(mergeStructuredLogs([rows, rows.toReversed()])).toEqual({ logs: rows, duplicateCount: rows.length });
});

test('別ファイルで同じ発言が繰り返されると最大回数を残し、時刻なしと同時刻の別発言を区別する', async () => {
  const log = fc.record({
    createdAt: fc.constantFrom(undefined, 0, 1),
    channel: fc.constantFrom(undefined, '', 'main', 'a:b', 'a'),
    tab: fc.constantFrom('[main]', '[メイン]'),
    color: fc.constantFrom(null, '#ffffff'),
    character: fc.constantFrom('探索者', 'b:c', 'c'),
    message: fc.constantFrom('1d6 ＞ 5', '会話', '会話\n続き'),
  });
  await fc.assert(
    fc.property(
      fc
        .array(log, { minLength: 1, maxLength: 8 })
        .chain((pool) => fc.array(fc.array(fc.constantFrom(...pool), { maxLength: 12 }), { maxLength: 5 })),
      (sources) => {
        const expected: StructuredLog[] = [];
        for (const file of sources) {
          // 既に出力した発言とファイルの先頭から順に1対1で突き合わせる。
          const remaining = [...expected];
          for (const row of file) {
            const match = remaining.findIndex(
              (other) =>
                row.createdAt !== undefined &&
                row.createdAt === other.createdAt &&
                row.channel === other.channel &&
                row.character === other.character &&
                row.message === other.message,
            );
            if (match < 0) expected.push(row);
            else remaining.splice(match, 1);
          }
        }
        expect(mergeStructuredLogs(sources)).toEqual({
          logs: expected,
          duplicateCount: sources.flat().length - expected.length,
        });
      },
    ),
  );
});
