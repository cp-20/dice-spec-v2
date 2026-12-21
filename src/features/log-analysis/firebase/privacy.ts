import type { AnalysisDocument } from './schema';

type AnalysisRecordsPrivacy = Pick<AnalysisDocument, 'visibilityLevel' | 'showRecordDetails'>;
type FileSettings = AnalysisRecordsPrivacy & Pick<AnalysisDocument, 'title'>;
export type AnalysisFileIssue = 'records' | 'missingRecords' | 'image';

export const canReadAnalysisRecords = (privacy: AnalysisRecordsPrivacy) =>
  privacy.visibilityLevel !== 'private' && privacy.showRecordDetails;

// 通常の保存でも、未反映のファイルは再試行する。以前の状態が不明なときは両方を最新の状態に揃える。
export const analysisFilesToSync = (
  previous: FileSettings | undefined,
  saved: FileSettings,
  pending: readonly AnalysisFileIssue[] = [],
) => {
  const visibilityChanged = previous?.visibilityLevel !== saved.visibilityLevel;
  const regenerateImage = previous?.title !== saved.title || pending.includes('image');
  return {
    records:
      visibilityChanged ||
      previous?.showRecordDetails !== saved.showRecordDetails ||
      pending.some((issue) => issue !== 'image'),
    image: regenerateImage || visibilityChanged,
    regenerateImage,
  };
};
