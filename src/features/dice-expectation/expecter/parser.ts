import { tokenize } from './tokenizer';
import type { DiceAST, Expression, Operator } from './type';

const precedence = { '(': 0, '+': 1, '-': 1, '*': 2, '/': 2 };

export class ParserError extends Error {}

const parseDiceExpression = (expression: string): Expression => {
  const stack: Expression[] = [];
  const operators: (Operator | '(')[] = [];
  let expectsOperand = true;

  // 値と二項演算子の並びを先に検証するので、演算子の左右には必ず値がある。
  const applyOperator = () => {
    const operator = operators.pop() as Operator;
    const right = stack.pop()!;
    const left = stack.pop()!;
    stack.push({ type: 'operation', operator, left, right });
  };

  for (const token of tokenize(expression)) {
    if (expectsOperand !== (token === '(' || typeof token === 'object')) {
      throw new ParserError('Invalid expression');
    }

    if (typeof token === 'object') {
      stack.push(token);
      expectsOperand = false;
    } else if (token === '(') {
      operators.push(token);
    } else if (token === ')') {
      while (operators.length && operators.at(-1) !== '(') applyOperator();
      if (operators.pop() !== '(') throw new ParserError('Invalid expression');
    } else {
      while (operators.length && precedence[operators.at(-1)!] >= precedence[token]) applyOperator();
      operators.push(token);
      expectsOperand = true;
    }
  }

  if (expectsOperand || operators.includes('(')) throw new ParserError('Invalid expression');
  while (operators.length) applyOperator();
  return stack[0];
};

export const parseDiceCommand = (command: string): DiceAST => {
  const parts = command.split(/(>=|<=)/);
  if (parts.length === 1) return parseDiceExpression(command);
  if (parts.length !== 3) throw new ParserError('Invalid comparison');

  const [expression, sign, rawTarget] = parts;
  const target = rawTarget.trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(target) || !Number.isFinite(Number(target))) {
    throw new ParserError('Invalid target');
  }

  return {
    type: 'comparing',
    expression: parseDiceExpression(expression),
    target,
    sign: sign as '>=' | '<=',
  };
};
