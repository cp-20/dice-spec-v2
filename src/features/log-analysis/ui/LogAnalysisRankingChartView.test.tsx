import { render, screen } from '@testing-library/react';

import { LogAnalysisRankingChartView } from './LogAnalysisRankingChartView';

test('偏差値0は上位100%、50は上位50%として区別する', () => {
  render(
    <>
      <LogAnalysisRankingChartView score={0} />
      <LogAnalysisRankingChartView score={50} />
      <LogAnalysisRankingChartView score={60} />
    </>,
  );
  expect(screen.getByRole('img', { name: '偏差値0 (上位100.0%)' }).textContent).toContain('100.0');
  expect(screen.getByRole('img', { name: '偏差値50 (上位50.0%)' }).textContent).toContain('50.0');
  expect(screen.getByRole('img', { name: '偏差値60 (上位15.9%)' }).textContent).toContain('15.9');
});

test('画面表示と共有用の図を同時に描画しても、それぞれ自身の切り抜き領域を使う', () => {
  const { container } = render(
    <>
      <LogAnalysisRankingChartView score={90} />
      <LogAnalysisRankingChartView score={-20} />
    </>,
  );
  const clips = Array.from(container.querySelectorAll('clipPath'), (clip) => clip.id);
  expect(new Set(clips).size).toBe(2);
  expect(Array.from(container.querySelectorAll('rect'), (r) => r.getAttribute('clip-path'))).toEqual(
    clips.flatMap((id) => Array(2).fill('url(#' + id + ')')),
  );
  expect(Array.from(container.querySelectorAll('rect'), (r) => r.getAttribute('width'))).toEqual([
    '440',
    '0',
    '0',
    '440',
  ]);
});
