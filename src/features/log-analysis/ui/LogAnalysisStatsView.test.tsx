import { render } from '@testing-library/react';

import { analyzeCcfoliaLog } from '@/features/log-analysis/ccfolia';

import { LogAnalysisStatsView } from './LogAnalysisStatsView';
import { SharingAnalysisResultScreen } from './SharingAnalysisResultScreen';

const check = '2D6+2>=5 (2D6+2>=5) ＞ 5[2,3]+2 ＞ 7 ＞ 成功';
const rating = 'K20+3 KeyNo.20c[10]+3 ＞ 2D:[6,4 1,4]=10,5 ＞ 8,3+3 ＞ 1回転 ＞ 14';

test.each([
  [[rating], '7.5', '-', '1回/ 2個'],
  [[check, rating], '6.67', '100%/ 1回を評価', '2回/ 3個'],
  [[check], '5', '100%', '1回'],
] as const)('混在する威力表を評価回数から除き、画面と共有画像の数値を揃える %j', (messages, mean, rate, dice) => {
  const result = analyzeCcfoliaLog(
    'SwordWorld2.5',
    messages.map((message) => ({ message, character: '剣士', tab: '[main]', color: null })),
  )[0]!;
  const view = render(<LogAnalysisStatsView result={result} />);
  const image = render(<SharingAnalysisResultScreen analysisResult={result} />);
  for (const { container } of [view, image]) {
    expect(container.textContent).toContain('平均' + mean);
    expect(container.textContent).toContain('成功率' + rate + 'ダイスを振った回数');
    expect(container.textContent).toContain('ダイスを振った回数' + dice);
    expect(container.textContent).not.toContain('NaN');
  }
});

test('評価件数を保存する前の文書では保存済みの成功率を表示する', () => {
  const summary = { average: 7, diceCount: 3, diceRollCount: 3, deviationScore: 50, successRate: 100 / 3 };
  const view = render(<LogAnalysisStatsView result={{ summary }} />);
  const image = render(<SharingAnalysisResultScreen analysisResult={{ summary }} />);
  for (const { container } of [view, image]) {
    expect(container.textContent).toContain('成功率33.33%');
    expect(container.textContent).not.toContain('回を評価');
    expect(container.textContent).not.toContain('3個');
  }
});
