import { analyzeDiceExpression } from './analyzer';
import { CalculationLimitError } from './analyzer/limits';
import { formatInput } from './analyzer/utils';
import { parseDiceCommand } from './parser';
import type { ExpectResult } from './type';

export { MAX_OUTCOMES, MAX_PAIRS } from './analyzer/limits';

export type SuccessExpectResult = {
  success: true;
} & ExpectResult;

type FailedExpectResult = {
  success: false;
  message: string;
  limit?: CalculationLimitError['limit'];
};

export type DiceExpecterResult = SuccessExpectResult | FailedExpectResult;

export const diceExpecter = (input: string): DiceExpecterResult => {
  try {
    const formattedInput = formatInput(input);
    const ast = parseDiceCommand(formattedInput);

    const result = analyzeDiceExpression(ast);
    return { success: true, ...result };
  } catch (err) {
    if (err instanceof CalculationLimitError) return { success: false, message: err.message, limit: err.limit };
    return { success: false, message: String(err) };
  }
};
