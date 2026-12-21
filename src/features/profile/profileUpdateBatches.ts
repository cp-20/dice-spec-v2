const FIRESTORE_BATCH_WRITE_LIMIT = 500;

// 最初のバッチには users の更新も含めるため、解析は一律499件ずつに分ける。
export const MAX_ANALYSES_PER_PROFILE_BATCH = FIRESTORE_BATCH_WRITE_LIMIT - 1;

export const splitProfileUpdateBatches = <T>(analyses: T[]): T[][] => {
  const batches: T[][] = [];
  for (let index = 0; index < analyses.length; index += MAX_ANALYSES_PER_PROFILE_BATCH) {
    batches.push(analyses.slice(index, index + MAX_ANALYSES_PER_PROFILE_BATCH));
  }
  return batches.length > 0 ? batches : [[]];
};
