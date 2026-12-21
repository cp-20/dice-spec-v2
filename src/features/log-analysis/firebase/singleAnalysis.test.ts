import { FirebaseError } from 'firebase/app';

import { analysisReadFailure } from './singleAnalysis';

test('閲覧権限のない解析は未登録と区別できず、障害時は読めなかった原因を保持する', () => {
  const hidden = analysisReadFailure(new FirebaseError('permission-denied', '非公開'));
  const missing = analysisReadFailure(new FirebaseError('not-found', '未登録'));
  expect(hidden).toEqual(missing);
  expect(hidden).toEqual({ analysis: null, loading: false, error: null });

  const outage = new FirebaseError('unavailable', 'サービス停止中');
  const failure = analysisReadFailure(outage);
  expect(failure.loading).toBe(false);
  expect(failure.error?.cause).toBe(outage);
});
