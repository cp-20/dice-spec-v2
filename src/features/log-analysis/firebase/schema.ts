import { type FieldValue, type DocumentSnapshot, Timestamp } from 'firebase/firestore';
import * as v from 'valibot';

import { publicUserSchema } from '@/features/user/firebase/schema';

import { ALL_CHARACTER_ID, type DiceResultForCharacter, type MessageParserResult, systemIds } from '../model';

export const analysisVisibilityLevelSchema = v.union([
  v.literal('private'),
  v.literal('unlisted'),
  v.literal('public'),
]);

export type AnalysisVisibilityLevel = v.InferOutput<typeof analysisVisibilityLevelSchema>;

const characterResultSummaryRecordSchema = v.object({
  evaluation: v.string(),
  results: v.array(v.number()),
  target: v.number(),
  skillName: v.nullable(v.string()),
  evaluationStatus: v.union([v.literal('success'), v.literal('failure'), v.literal('other')]),
});

const analysisSummarySchema = v.object({
  average: v.number(),
  deviationScore: v.number(),
  successRate: v.number(),
  evaluatedRollCount: v.optional(v.number()),
  diceRollCount: v.number(),
  diceCount: v.number(),
});

const characterResultSchema = v.object({
  id: v.string(),
  name: v.string(),
  summary: analysisSummarySchema,
  summaryRecords: v.array(characterResultSummaryRecordSchema),
});

const analysisDocumentSchema = v.pipe(
  v.object({
    id: v.string(),
    title: v.string(),
    ownerUid: v.string(),
    systemId: v.picklist(systemIds),
    visibilityLevel: analysisVisibilityLevelSchema,
    showRecordDetails: v.boolean(),
    characterResults: v.pipe(v.array(characterResultSchema), v.minLength(1)),
    sessionDate: v.instance(Timestamp),
    createdAt: v.instance(Timestamp),
    updatedAt: v.instance(Timestamp),
    primaryDeviationScore: v.number(),
    owner: publicUserSchema,
  }),
  v.check(
    (analysis) =>
      analysis.characterResults[0]?.id === ALL_CHARACTER_ID &&
      analysis.characterResults[0].summary.deviationScore === analysis.primaryDeviationScore,
    '全体集計が解析結果の先頭に必要です',
  ),
);

export type AnalysisDocument = v.InferOutput<typeof analysisDocumentSchema>;

export const parseAnalysisDocument = (data: unknown): AnalysisDocument | null => {
  const result = v.safeParse(analysisDocumentSchema, data);
  return result.success ? result.output : null;
};

// 表示・編集・削除はいずれも同じ ID を使う。保存先と内容が異なる文書は読み込まない。
export const parseAnalysisSnapshot = (snapshot: DocumentSnapshot) => {
  const analysis = parseAnalysisDocument(snapshot.data({ serverTimestamps: 'estimate' }));
  return analysis?.id === snapshot.id ? analysis : null;
};

export type NewAnalysisDocument = Omit<AnalysisDocument, 'createdAt' | 'updatedAt'> & {
  createdAt: FieldValue;
  updatedAt: FieldValue;
};

type AssertEqual<T, Expected> = T extends Expected ? (Expected extends T ? unknown : never) : never;

const _testAnalysisResultsType: AssertEqual<
  AnalysisDocument['characterResults'][number],
  Omit<DiceResultForCharacter, 'results'> & { summaryRecords: MessageParserResult[] }
> = true;

const characterResultRecordSchema = v.object({
  ...characterResultSummaryRecordSchema.entries,
  fullStr: v.string(),
});

export const analysisRecordsContentSchema = v.object({
  characterRecords: v.array(
    v.object({
      characterId: v.string(),
      records: v.array(characterResultRecordSchema),
    }),
  ),
});

export type AnalysisRecordsDocument = v.InferOutput<typeof analysisRecordsContentSchema>;

const _testAnalysisRecordType: AssertEqual<
  AnalysisRecordsDocument['characterRecords'][number]['records'][number],
  DiceResultForCharacter['results'][number]
> = true;
