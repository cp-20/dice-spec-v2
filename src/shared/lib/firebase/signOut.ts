// oxlint-disable-next-line dice/guard-sign-out -- 離脱確認が通った後にだけFirebaseへログアウトを依頼する。
import { signOut, type Auth } from 'firebase/auth';

export const BEFORE_SIGN_OUT_EVENT = 'dice-spec:before-sign-out';

export const signOutWithGuard = async (auth: Auth): Promise<boolean> => {
  const event = new Event(BEFORE_SIGN_OUT_EVENT, { cancelable: true });
  if (!window.dispatchEvent(event)) return false;

  await signOut(auth);
  return true;
};
