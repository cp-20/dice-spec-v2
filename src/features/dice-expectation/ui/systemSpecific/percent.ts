import { round } from '@/shared/lib/round';

export const percent = (value: number) => {
  const tenths = value * 1000;
  const lower = Math.floor(tenths);
  const halfway = Math.abs(tenths - lower - 0.5) <= Number.EPSILON * 1000;
  return (halfway ? lower + (lower % 2) : Math.round(tenths)) / 10;
};

export const detailedPercent = (value: number) => {
  const percentage = value * 100;
  if (percentage < 0.1) return round(percentage, 3);
  if (percentage < 1) return round(percentage, 2);
  return percent(value);
};
