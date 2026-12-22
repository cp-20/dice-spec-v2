import type { Token } from './type';

const symbols = ['(', ')', '+', '-', '*', '/'] as const;

export const tokenize = (command: string): Token[] => {
  const tokens: Token[] = [];
  // 空白はトークンの境界。数やダイスの途中の空白を消すと別の式に変わってしまう。
  const tokenRegexp = /(\d+)(?:([bp]?d)(\d*))?|(\S)/gi;
  for (const match of command.matchAll(tokenRegexp)) {
    const [, digits, kind, faces, character] = match;
    if (character) {
      const symbol = symbols.find((candidate) => candidate === character);
      if (!symbol) throw new Error(`Unexpected token: ${command.slice(match.index)}`);
      tokens.push(symbol);
    } else if (kind) {
      const mode = kind.toLowerCase();
      tokens.push({
        type: 'dice',
        kind: mode === 'bd' ? 'bonus' : mode === 'pd' ? 'penalty' : 'normal',
        num: Number(digits),
        faces: faces === '' ? 6 : Number(faces),
      });
    } else {
      if (!Number.isFinite(Number(digits))) throw new Error('Invalid number');
      tokens.push({ type: 'number', value: BigInt(digits!) });
    }
  }
  return tokens;
};
