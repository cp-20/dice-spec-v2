import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { userEvent } from 'vitest/browser';

import { analyzeCcfoliaLog } from '@/features/log-analysis/ccfolia';
import html from '@/features/log-analysis/ccfolia/fixtures/new.html?raw';
import { parseHtmlLog } from '@/features/log-analysis/ccfolia/htmlParser';

import { LogAnalysisChartsView } from './LogAnalysisChartsView';

afterEach(cleanup);
test('出目区間の回数と評価の回数をそれぞれ対応する棒で確認できる', async () => {
  const { results } = analyzeCcfoliaLog('CoC7th', parseHtmlLog(html))[0]!;
  render(<LogAnalysisChartsView records={results} system="CoC7th" />);
  for (const [name, index, text] of [
    ['出目の分布', 1, '出目 11-20'],
    ['判定結果の内訳', 4, 'ハード成功'],
  ] as const) {
    const chart = await screen.findByRole('img', { name });
    const bar = () => chart.querySelectorAll('rect[fill="rgba(100, 116, 139, 0.5)"]')[index]!;
    await waitFor(() => {
      expect(bar().getBoundingClientRect().width).toBeGreaterThan(2);
      expect(bar().getBoundingClientRect().height).toBeGreaterThan(2);
    });
    await userEvent.hover(bar());
    await waitFor(() => {
      const tooltip = Array.from(document.querySelectorAll('.ts-chart-tooltip')).find((el) =>
        el.textContent?.includes(text),
      )?.textContent;
      expect(tooltip).toContain(text);
      expect(tooltip).toContain('1回');
    });
    await userEvent.unhover(bar());
  }
});

test('判定結果の横棒は回数にかかわらず上から順に移動でき、絞り込み直後も現在の回数を表示する', async () => {
  const { results } = analyzeCcfoliaLog('CoC7th', parseHtmlLog(html))[0]!;
  const { rerender } = render(<LogAnalysisChartsView records={results} system="CoC7th" />);
  const chart = await screen.findByRole('img', { name: '判定結果の内訳' });
  await waitFor(() =>
    expect(
      chart.querySelectorAll('rect[fill="rgba(100, 116, 139, 0.5)"]')[1]!.getBoundingClientRect().width,
    ).toBeGreaterThan(2),
  );
  const labels = ['ファンブル', '失敗', 'レギュラー成功', '成功', 'ハード成功', 'イクストリーム成功', 'クリティカル'];
  for (const records of [results, results.filter((r) => r.evaluation !== '失敗')]) {
    rerender(<LogAnalysisChartsView records={records} system="CoC7th" />);
    const plot = await screen.findByRole('img', { name: '判定結果の内訳' });
    for (const [i, label] of labels.entries()) {
      fireEvent.keyDown(plot, { key: i === 0 ? 'Home' : 'ArrowDown' });
      const tip = document.querySelector('.ts-chart-tooltip');
      expect(tip?.textContent).toBe(label + '回数' + records.filter((r) => r.evaluation === label).length + '回');
    }
  }
});

test('保存済みの未知の評価名は判定結果のグラフに混ぜず、元の出目は表示する', async () => {
  const results = [
    { results: [44], target: 60, skillName: null, evaluation: 'constructor', evaluationStatus: 'other' as const },
  ];
  render(<LogAnalysisChartsView records={results} system="CoC6th" />);
  const chart = await screen.findByRole('img', { name: '出目の分布' });
  await waitFor(() =>
    expect(
      chart.querySelectorAll('rect[fill="rgba(100, 116, 139, 0.5)"]')[4]!.getBoundingClientRect().height,
    ).toBeGreaterThan(1),
  );
});
