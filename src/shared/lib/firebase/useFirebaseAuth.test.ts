import { FirebaseError } from 'firebase/app';
import { AuthErrorCodes } from 'firebase/auth';

import { isExpectedSignInCancellation, isSignInNetworkFailure } from './useFirebaseAuth';

test('ログインポップアップの終了と競合を正常なキャンセルとして扱う', () => {
  expect(isExpectedSignInCancellation(new FirebaseError(AuthErrorCodes.POPUP_CLOSED_BY_USER, 'closed'))).toBe(true);
  expect(isExpectedSignInCancellation(new FirebaseError(AuthErrorCodes.EXPIRED_POPUP_REQUEST, 'cancelled'))).toBe(true);
  expect(isExpectedSignInCancellation(new FirebaseError(AuthErrorCodes.USER_CANCELLED, 'cancelled'))).toBe(true);
  expect(isExpectedSignInCancellation(new FirebaseError('auth/network-request-failed', 'failed'))).toBe(false);
});

test('通信の失敗とスクリプトの取得失敗だけを、SDK内部の異常と区別する', () => {
  const internal = (customData?: Record<string, unknown>) =>
    new FirebaseError(AuthErrorCodes.INTERNAL_ERROR, 'internal', customData);
  const blocked: Record<string, unknown> = Object.assign(new Event('error'));
  expect(isSignInNetworkFailure(new FirebaseError(AuthErrorCodes.NETWORK_REQUEST_FAILED, 'failed'))).toBe(true);
  expect(isSignInNetworkFailure(internal(blocked))).toBe(true);
  expect(isSignInNetworkFailure(internal())).toBe(false);
  expect(isSignInNetworkFailure(internal({ appName: '[DEFAULT]' }))).toBe(false);
  expect(isSignInNetworkFailure(new Error('internal'))).toBe(false);
});
