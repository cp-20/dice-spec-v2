export type DiceAST = Expression | ComparingExpression;

type ComparingExpression = {
  type: 'comparing';
  expression: Expression;
  target: string;
  sign: InequalitySign;
};

export type Expression = DiceExpression | NumberExpression | OperationExpression;

export type DiceExpression = {
  type: 'dice';
  kind: 'normal' | 'bonus' | 'penalty';
  num: number;
  faces: number;
};

type NumberExpression = {
  type: 'number';
  value: bigint;
};

type OperationExpression = {
  type: 'operation';
  operator: Operator;
  left: Expression;
  right: Expression;
};

export type Operator = '+' | '-' | '*' | '/';

type Parenthesis = '(' | ')';

type InequalitySign = '>=' | '<=';

export type Token = Parenthesis | Operator | NumberExpression | DiceExpression;

export type ExpectResult = ExpectResultWithTarget | ExpectResultWithoutTarget;

type ExpectResultWithoutTarget = {
  withTarget: false;
  mean: number;
  SD: number;
  variance: number;
  range: {
    min: number;
    max: number;
  };
  CI: {
    min: number;
    max: number;
  };
  distribution: Record<string, number>;
};

type ExpectResultWithTarget = {
  withTarget: true;
  target: {
    sign: InequalitySign;
    text: string;
    boundary: number | null;
  };
  chance: number;
} & Omit<ExpectResultWithoutTarget, 'withTarget'>;
