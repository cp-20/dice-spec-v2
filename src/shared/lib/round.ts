// oxlint-disable-next-line no-alert -- 承認の仕組みの試験
// oxlint-disable-next-line no-console -- 承認の仕組みの試験
export const round = (value: number, precision: number) => {
  const multiplier = 10 ** precision;
  return Math.round(value * multiplier) / multiplier;
};
