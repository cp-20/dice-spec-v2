import { Timestamp } from 'firebase/firestore';
import * as v from 'valibot';

import { toPublicUser, userDocumentSchema } from '@/features/account/schema';
import { analyzeCcfoliaLog } from '@/features/log-analysis/ccfolia';
import type { SaveAnalysisPayload } from '@/features/log-analysis/firebase/mutations';
import type { DiceResultForCharacter } from '@/features/log-analysis/model';

import type { setupFirebaseIntegration } from './firebase';

export const messages = [
  'CC<=60 【聞き耳】 (1D100<=60) ボーナス・ペナルティダイス[0] ＞ 45 ＞ 45 ＞ レギュラー成功',
  'CC<=30 【目星】 (1D100<=30) ボーナス・ペナルティダイス[0] ＞ 95 ＞ 95 ＞ 失敗',
];
export const analysisResults = () =>
  analyzeCcfoliaLog(
    'CoC7th',
    messages.map((message, index) => ({
      tab: '[main]',
      character: ['探索者', '相棒'][index]!,
      message,
      color: null,
    })),
  ) as [all: DiceResultForCharacter, explorer: DiceResultForCharacter, partner: DiceResultForCharacter];

export const analysisPayload = async ({
  uid,
  read,
}: Pick<ReturnType<typeof setupFirebaseIntegration>, 'uid' | 'read'>): Promise<SaveAnalysisPayload> => {
  const ownerUid = uid();
  const owner = toPublicUser(v.parse(userDocumentSchema, await read('users/' + ownerUid)));
  return {
    owner,
    ownerUid,
    systemId: 'CoC7th',
    title: '雨の洋館',
    visibilityLevel: 'public',
    showRecordDetails: false,
    sessionDate: new Date(1700000000000),
    characterResults: analysisResults(),
  };
};

export const savedAnalysis = (id: string, ownerUid: string, overrides: Record<string, unknown> = {}) => {
  const timestamp = Timestamp.fromMillis(1700000000000);
  const results = analysisResults();
  return {
    id,
    ownerUid,
    owner: { id: ownerUid, name: '作成者', plan: 'free', createdAt: timestamp, updatedAt: timestamp },
    systemId: 'CoC7th',
    title: id,
    visibilityLevel: 'public',
    showRecordDetails: false,
    sessionDate: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
    characterResults: results.map(({ results: records, ...character }) => ({
      ...character,
      summaryRecords: records.map(({ fullStr: _fullStr, ...record }) => record),
    })),
    primaryDeviationScore: results[0].summary.deviationScore,
    ...overrides,
  };
};
