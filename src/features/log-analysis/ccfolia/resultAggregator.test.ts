import type { System } from '../model';
import { aggregateResults } from './resultAggregator';

const diceRange: Record<System, [min: number, max: number]> = {
  CoC6th: [1, 100],
  CoC7th: [1, 100],
  emoklore: [1, 10],
  nechronica: [1, 10],
  shinobigami: [2, 12],
  'SwordWorld2.5': [2, 12],
};

test.each(Object.entries(diceRange) as [System, [number, number]][])(
  '%s の分布には最小値と最大値を含め、保存済みの範囲外の値は含めない',
  (system, [min, max]) => {
    const results = [min - 1, min, max, max + 1];
    const { data } = aggregateResults(
      [{ evaluation: '', evaluationStatus: 'other', results, target: -1, skillName: null }],
      system,
    );

    expect(data[0]).toBe(1);
    expect(data[data.length - 1]).toBe(1);
    expect(data.reduce((total, count) => total + count, 0)).toBe(2);
  },
);
