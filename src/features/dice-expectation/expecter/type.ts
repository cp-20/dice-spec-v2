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

export type NumberExpression = {
  type: 'number';
  value: bigint;
};

export type OperationExpression = {
  type: 'operation';
  operator: Operator;
  left: Expression;
  right: Expression;
};

export type Operator = '+' | '-' | '*' | '/';

export type Parenthesis = '(' | ')';

type InequalitySign = '>=' | '<=';

export type Token = Parenthesis | Operator | NumberExpression | DiceExpression;

export type ExpectResult = ExpectResultWithTarget | ExpectResultWithoutTarget;

type ExpectResultWithoutTarget = {
  withTarget: false;
  // 期待値 (expected value)
  mean: number;
  // 標準偏差 (standard deviation)
  SD: number;
  // 分散 (variance)
  variance: number;
  // 範囲 (range)
  range: {
    min: number;
    max: number;
  };
  // 信頼区間 (confidence interval)
  CI: {
    min: number;
    max: number;
  };
  // 分布 (distribution)
  distribution: Record<string, number>;
};

type ExpectResultWithTarget = {
  withTarget: true;
  target: {
    sign: InequalitySign;
    // 比較と表示に同じ10進表記を使う。
    text: string;
    // 「以上」なら達成できる最小の出目、「以下」なら最大の出目。達成できない場合はnull。
    boundary: number | null;
  };
  // 確率 (possibility)
  chance: number;
} & Omit<ExpectResultWithoutTarget, 'withTarget'>;
