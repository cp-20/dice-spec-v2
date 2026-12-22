import type { AnalysisDocument } from './schema';

type AnalysisRecordsPrivacy = Pick<AnalysisDocument, 'visibilityLevel' | 'showRecordDetails'>;
type FileSettings = AnalysisRecordsPrivacy & Pick<AnalysisDocument, 'title'>;
export type AnalysisFileIssue = 'records' | 'missingRecords' | 'image';

export const canReadAnalysisRecords = (privacy: AnalysisRecordsPrivacy) =>
  privacy.visibilityLevel !== 'private' && privacy.showRecordDetails;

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
