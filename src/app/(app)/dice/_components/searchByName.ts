const normalize = (text: string) => text.normalize('NFKC').toLowerCase().replaceAll(/\s/g, '');

const locate = (name: string, query: string) => {
  const whole = name.indexOf(query);
  if (whole !== -1) return { width: query.length, start: whole };
  let start = -1;
  let end = -1;
  for (const char of query) {
    end = name.indexOf(char, end + 1);
    if (end === -1) return undefined;
    if (start === -1) start = end;
  }
  return { width: end - start + 1, start };
};

// 略称の「ソドワ」で「ソード・ワールド」を見つけるため、includesだけで判定しない。
export const searchByName = <T extends { name: string }>(items: T[], query: string): T[] => {
  const target = normalize(query);
  if (!target) return items;
  return items
    .flatMap((item) => {
      const position = locate(normalize(item.name), target);
      return position ? [{ item, ...position }] : [];
    })
    .sort((a, b) => a.width - b.width || a.start - b.start)
    .map(({ item }) => item);
};
