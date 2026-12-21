import type { Operator, Parenthesis, Token } from './type';

export class TokenizerError extends Error {}

export const tokenize = (command: string): Token[] => {
  const tokens: Token[] = [];
  // 空白はトークンの境界。数やダイスの途中の空白を消すと別の式に変わってしまう。
  const tokenRegexp = /(\d+)(?:([bp]?d)(\d*))?|([()*+\-/])|(\S)/gi;
  for (const match of command.matchAll(tokenRegexp)) {
    const [, digits, kind, faces, symbol, invalid] = match;
    if (invalid) throw new TokenizerError(`Unexpected token: ${command.slice(match.index)}`);
    if (symbol) {
      tokens.push(symbol as Operator | Parenthesis);
    } else if (kind) {
      const mode = kind.toLowerCase();
      tokens.push({
        type: 'dice',
        kind: mode === 'bd' ? 'bonus' : mode === 'pd' ? 'penalty' : 'normal',
        num: Number(digits),
        faces: faces === '' ? 6 : Number(faces),
      });
    } else {
      if (!Number.isFinite(Number(digits))) throw new TokenizerError('Invalid number');
      tokens.push({ type: 'number', value: BigInt(digits) });
    }
  }
  return tokens;
};
