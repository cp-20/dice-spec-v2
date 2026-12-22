import { canReadAnalysisRecords, analysisFilesToSync } from './privacy';

const states = (['private', 'unlisted', 'public'] as const).flatMap((visibilityLevel) =>
  [false, true].map((showRecordDetails) => ({ visibilityLevel, showRecordDetails })),
);

test('第三者は公開または限定公開かつ原文公開を有効にしたときだけ原文を読める', () => {
  expect(states.filter(canReadAnalysisRecords)).toEqual([
    { visibilityLevel: 'unlisted', showRecordDetails: true },
    { visibilityLevel: 'public', showRecordDetails: true },
  ]);
});

test('公開設定やタイトルが変わらないときは、前回の保存で失敗したファイルだけを更新する', () => {
  const settings = { ...states[0]!, title: '卓' };
  for (const records of [[], ['records'], ['missingRecords']] as const) {
    for (const image of [[], ['image']] as const) {
      expect(analysisFilesToSync(settings, settings, [...records, ...image])).toEqual({
        records: records.length > 0,
        image: image.length > 0,
        regenerateImage: image.length > 0,
      });
    }
  }
});

test.each(states)(
  '公開設定の全遷移で、原文の表示は原文だけに、公開範囲は両ファイルに反映する ($visibilityLevel, $showRecordDetails)',
  (previous) => {
    for (const next of states) {
      const before = { ...previous, title: 'セッション' };
      expect(analysisFilesToSync(before, { ...next, title: before.title })).toEqual({
        records: previous !== next,
        image: previous.visibilityLevel !== next.visibilityLevel,
        regenerateImage: false,
      });
      expect(analysisFilesToSync(before, { ...next, title: '改題' })).toEqual({
        records: previous !== next,
        image: true,
        regenerateImage: true,
      });
      expect(analysisFilesToSync(undefined, before)).toEqual({ records: true, image: true, regenerateImage: true });
    }
  },
);
