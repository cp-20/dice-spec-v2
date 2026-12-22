export const ALL_CHARACTER_ID = 'all';
// firestore.rules の保存上限と一致させる
export const SAVE_ANALYSIS_LIMIT_FREE = 3;
export const SKILL_SUMMARY_PREVIEW_COUNT_FREE = 4;
export const ALL_CHARACTER_NAME = '[ALL]';

export const systemIds = ['emoklore', 'CoC6th', 'CoC7th', 'shinobigami', 'nechronica', 'SwordWorld2.5'] as const;
export type System = (typeof systemIds)[number];
export const systemNames = {
  emoklore: 'エモクロアTRPG',
  CoC6th: 'クトゥルフ神話TRPG',
  CoC7th: '新クトゥルフ神話TRPG',
  shinobigami: 'シノビガミ',
  nechronica: 'ネクロニカ',
  'SwordWorld2.5': 'ソード・ワールド2.5',
} as const satisfies Record<System, string>;
export const systemNamesWithEdition = Object.values({
  ...systemNames,
  CoC6th: `${systemNames.CoC6th} (6版)`,
  CoC7th: `${systemNames.CoC7th} (7版)`,
});

type SystemMessageParserResult = {
  evaluation: string;
  results: number[];
  target: number;
  skillName: string | null;
};

export type SystemMessageParser = (message: string) => SystemMessageParserResult | null;

export type MessageParserResult = SystemMessageParserResult & {
  evaluationStatus: 'success' | 'failure' | 'other';
};

export type SystemStats = {
  average: number;
  variance: number;
  better: 'low' | 'high';
  pivots: number[];
  evaluations: Array<{ label: string; status: 'success' | 'failure' | 'other' }>;
};

export type DiceResultSummary = {
  successRate: number;
  evaluatedRollCount?: number;
  average: number;
  diceRollCount: number;
  diceCount: number;
  deviationScore: number;
};

export type DiceResultForCharacter = {
  id: string;
  name: string;
  results: Array<MessageParserResult & { fullStr: string }>;
  summary: DiceResultSummary;
};
