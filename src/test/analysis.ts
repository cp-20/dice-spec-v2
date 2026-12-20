import { doc, getDocFromServer, Timestamp } from 'firebase/firestore';
import * as v from 'valibot';

import { analyzeCcfoliaLog } from '@/features/log-analysis/ccfolia';
import type { SaveAnalysisPayload } from '@/features/log-analysis/firebase/mutations';
import { toPublicUser, userDocumentSchema } from '@/features/user/firebase/schema';
import { getFirebaseFirestore } from '@/shared/lib/firebase/firestore';

export const messages = [
  'CC<=60 【聞き耳】 (1D100<=60) ボーナス・ペナルティダイス[0] ＞ 45 ＞ 45 ＞ レギュラー成功',
  'CC<=30 【目星】 (1D100<=30) ボーナス・ペナルティダイス[0] ＞ 95 ＞ 95 ＞ 失敗',
];
export const analysisResults = () =>
  analyzeCcfoliaLog(
    'CoC7th',
    messages.map((message, index) => ({
      tab: '[main]',
      character: ['探索者', '相棒'][index],
      message,
      color: null,
    })),
  );

export const analysisPayload = async (ownerUid: string): Promise<SaveAnalysisPayload> => {
  const ownerSnapshot = await getDocFromServer(doc(getFirebaseFirestore(), 'users', ownerUid));
  const owner = toPublicUser(v.parse(userDocumentSchema, ownerSnapshot.data()));
  return {
    owner,
    ownerUid,
    systemId: 'CoC7th',
    title: '雨の洋館',
    visibilityLevel: 'public',
    showRecordDetails: false,
    sessionDate: Timestamp.fromMillis(1700000000000),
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
