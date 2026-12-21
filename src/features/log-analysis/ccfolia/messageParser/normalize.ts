export const normalizeParentheses = (message: string) => message.replaceAll('（', '(').replaceAll('）', ')');

// 欠けた値を飛ばすと、壊れた判定が別の個数の有効なロールになってしまう。
export const parseDiceList = (text: string, count: number, sides: number) => {
  const values = text.split(/[,、]/u).map(Number);
  return values.length === count && values.every((value) => Number.isInteger(value) && value >= 1 && value <= sides)
    ? values
    : null;
};
