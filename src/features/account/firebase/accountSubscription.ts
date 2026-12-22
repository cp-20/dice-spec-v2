import type { User } from 'firebase/auth';
import { doc, onSnapshot, runTransaction, serverTimestamp, type WithFieldValue } from 'firebase/firestore';
import * as v from 'valibot';

import { DEFAULT_DISPLAY_NAME, normalizeDisplayName } from '@/features/account/displayName';
import { type UserDocument, userDocumentSchema } from '@/features/account/schema';
// oxlint-disable-next-line dice/module-boundary -- Stripeの顧客の作成をサインインの直後に始めるため、ここだけ課金の機能を先に使う。
import { createCustomer } from '@/features/stripe/api';
import { toast } from '@/shared/components/ui/use-toast';
import { getFirebaseAuth } from '@/shared/lib/firebase/auth';
import { FIREBASE_COLLECTIONS } from '@/shared/lib/firebase/collections';
import { getFirebaseFirestore } from '@/shared/lib/firebase/firestore';
import { signOutWithGuard } from '@/shared/lib/firebase/signOut';
import { AvatarPreparationError, uploadAvatarFromUrlToStorage } from '@/shared/lib/firebase/storage/avatars';
import { getFirebaseStorage } from '@/shared/lib/firebase/storage/client';
import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';
import { captureClientException } from '@/shared/lib/sentryClient';

export const subscribeToAccount = (
  authUser: User,
  publish: (data: UserDocument | null) => void,
  fail: (error: unknown) => void,
) => {
  const auth = getFirebaseAuth();
  const firestore = getFirebaseFirestore();
  let creating = false;
  let subscribed = true;
  const isCurrent = () => subscribed && auth.currentUser?.uid === authUser.uid;

  const userRef = doc(firestore, FIREBASE_COLLECTIONS.users, authUser.uid);
  const failToRead = (error: Error) => {
    if (isCurrent()) fail(error);
  };

  const createAccount = async () => {
    try {
      let avatarUrl: string | undefined;
      if (authUser.photoURL) {
        try {
          avatarUrl = await uploadAvatarFromUrlToStorage(getFirebaseStorage(), authUser.uid, authUser.photoURL);
        } catch (err) {
          if (!(err instanceof AvatarPreparationError && err.code === 'INVALID_IMAGE')) captureClientException(err);
        }
      }

      if (!isCurrent() || !creating) return;
      const newUserDocument: WithFieldValue<UserDocument> = {
        id: authUser.uid,
        name: normalizeDisplayName(authUser.displayName ?? '') ?? DEFAULT_DISPLAY_NAME,
        ...(avatarUrl === undefined ? {} : { avatarUrl }),
        plan: 'free',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        stripeCustomerId: '',
        stripeSubscriptionId: '',
        analysisCount: 0,
        analysisCountSyncAnalysisId: null,
        ccfoliaCharacterCount: 0,
        ccfoliaCharacterCountSyncCharacterId: null,
      };
      const created = await runTransaction(firestore, async (transaction) => {
        const current = await transaction.get(userRef);
        if (current.exists() || !isCurrent()) return false;
        transaction.set(userRef, newUserDocument);
        return true;
      });
      if (created && isCurrent()) sendGoogleAnalyticsEvent('sign_up', { method: 'Google' });
    } catch (error) {
      if (!isCurrent()) return;
      captureClientException(error);
      toast({
        title: 'ログインに失敗しました',
        description: 'アカウントの初期化に失敗しました。時間をおいて再度お試しください。',
        variant: 'destructive',
      });

      try {
        await signOutWithGuard(auth);
      } catch (signOutError) {
        captureClientException(signOutError);
      }

      if (isCurrent()) publish(null);
    }
  };

  const unsubscribe = onSnapshot(
    userRef,
    { includeMetadataChanges: true },
    (snap) => {
      if (!isCurrent() || snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;

      if (!snap.exists()) {
        // 書き込みのロールバックによる再通知で作成やログアウトを繰り返さない。
        if (creating) return;
        creating = true;
        void createAccount();
        return;
      }

      creating = false;
      const parsed = v.safeParse(userDocumentSchema, snap.data());
      if (!parsed.success || parsed.output.id !== authUser.uid) {
        failToRead(new Error('アカウントの形式が正しくありません'));
        return;
      }
      const data = parsed.output;

      if (data.stripeCustomerId === '') {
        createCustomer().catch(captureClientException);
      }

      publish(data);
    },
    failToRead,
  );

  return () => {
    subscribed = false;
    unsubscribe();
  };
};
