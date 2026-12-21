export const readNumber = (input: HTMLInputElement) => {
  const value = input.valueAsNumber;
  return Number.isFinite(value) ? value : undefined;
};

export const replaceRow = <Row>(rows: Row[], index: number, row: NoInfer<Row>): Row[] => {
  const next = [...rows];
  next[index] = row;
  return next;
};
