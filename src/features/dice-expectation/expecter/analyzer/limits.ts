export const MAX_OUTCOMES = 10_000;
export const MAX_PAIRS = 1_000_000;

export class CalculationLimitError extends RangeError {
  constructor(public readonly limit: 'outcomes' | 'work') {
    super(limit === 'outcomes' ? `Too many outcomes (maximum: ${MAX_OUTCOMES})` : 'Calculation is too large');
  }
}
