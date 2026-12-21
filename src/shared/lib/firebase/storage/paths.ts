export const SHARED_IMAGE_SCOPES = {
  'analyze-logs': 'analyze-logs',
} as const;

export type SharedImageScope = (typeof SHARED_IMAGE_SCOPES)[keyof typeof SHARED_IMAGE_SCOPES];

export const analysisFilePrefixes = { records: 'analysis-records/', ogImages: 'analysis-og-images/' } as const;

export const storagePaths = {
  getAvatarPath: (uid: string, fileName: string) => `avatars/${uid}/${fileName}`,
  getSharedImagePath: (scope: SharedImageScope, imageId: string) => `shared-images/${scope}/${imageId}`,
  getAnalysisRecordsPath: (ownerUid: string, analysisId: string) =>
    `${analysisFilePrefixes.records}${ownerUid}/${analysisId}`,
  getAnalysisOgImagePath: (ownerUid: string, analysisId: string) =>
    `${analysisFilePrefixes.ogImages}${ownerUid}/${analysisId}`,
} as const;
