import { normalizeParentheses } from './normalize';

const skillNameRegex = /(?:【([^】]+)】)|(?:［([^］]+)］)|(?:《([^》]+)》)|(?:〈([^〉]+)〉)/u;

export const extractSkillNameFromMessage = (message: string): string | null => {
  const normalizedMessage = normalizeParentheses(message);

  // ダイス結果本文側の注釈を避けるため、コマンド部のみから技能名を抽出する
  const commandPart = normalizedMessage.split(/\s\(/u, 1)[0].replace(/^\(\d+\/\d+\)\s*/, '');
  // コマンドを含まず結果の式から始まるログでは、成否や命中部位は技能名ではない。
  if (/^\([^)]*\)\s/u.test(commandPart)) return null;
  const match = commandPart.match(skillNameRegex);
  const wrappedSkillName = match?.[1] ?? match?.[2] ?? match?.[3] ?? match?.[4];
  if (wrappedSkillName) return wrappedSkillName;

  const tokens = commandPart.trim().split(/\s+/u);
  if (tokens.length < 2) return null;

  return tokens[tokens.length - 1];
};
