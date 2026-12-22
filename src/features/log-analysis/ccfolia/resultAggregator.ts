import type { System } from '.';
import type { MessageParserResult } from './messageParser';
import { systemRules } from './messageParser';

export const aggregateResults = (results: MessageParserResult[], system: System) => {
  const stats = systemRules[system].stats;
  const labels = stats.pivots.slice(1).map((pivot, i) => {
    const min = stats.pivots[i];
    const max = pivot - 1;
    if (min === max) return `${min}`;
    return `${min}-${max}`;
  });

  const data = labels.map(() => 0);
  for (const roll of results) {
    for (const result of roll.results) {
      const index = stats.pivots.findIndex((pivot) => result < pivot) - 1;
      if (index >= 0) data[index]!++;
    }
  }

  return { labels, data };
};
