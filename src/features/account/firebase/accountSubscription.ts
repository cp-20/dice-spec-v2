import type { User } from 'firebase/auth';
import { doc, onSnapshot, runTransaction, serverTimestamp } from 'firebase/firestore';
import * as v from 'valibot';

import { createCustomer } from '@/features/stripe/api';
import { DEFAULT_DISPLAY_NAME, normalizeDisplayName } from '@/features/user/displayName';
import { type NewUserDocument, type UserDocument, userDocumentSchema } from '@/features/user/firebase/schema';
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

  const unsubscribe = onSnapshot(
    userRef,
    { includeMetadataChanges: true },
    async (snap) => {
      // 未確定のローカル更新ではアカウントや顧客を作らない。
      if (!isCurrent() || snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;

      if (!snap.exists()) {
        // 書き込みのロールバックによる再通知で作成やログアウトを繰り返さない。
        if (creating) return;
        creating = true;
        try {
          let avatarUrl: string | undefined;
          if (authUser.photoURL) {
            try {
              avatarUrl = await uploadAvatarFromUrlToStorage(getFirebaseStorage(), authUser.uid, authUser.photoURL);
            } catch (err) {
              console.error('Failed to upload Google avatar to Storage:', err);
              // 取得できない外部アイコンは初期アイコンへ戻し、アカウント作成は続ける。
              if (!(err instanceof AvatarPreparationError && err.code === 'INVALID_IMAGE')) captureClientException(err);
            }
          }

          // 画像を待つ間に別画面での登録を購読済みなら、初期化用のトランザクションは不要。
          if (!isCurrent() || !creating) return;
          const newUserDocument: NewUserDocument = {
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
          // 別のタブが先に登録したときは既存のプロフィールを使い、登録の計測も作成したタブだけで行う。
          const created = await runTransaction(firestore, async (transaction) => {
            const current = await transaction.get(userRef);
            if (current.exists() || !isCurrent()) return false;
            transaction.set(userRef, newUserDocument);
            return true;
          });
          if (created && isCurrent()) sendGoogleAnalyticsEvent('sign_up', { method: 'Google' });
        } catch (error) {
          if (!isCurrent()) return;
          console.error('Failed to create user document:', error);
          captureClientException(error);
          toast({
            title: 'ログインに失敗しました',
            description: 'アカウントの初期化に失敗しました。時間をおいて再度お試しください。',
            variant: 'destructive',
          });

          try {
            await signOutWithGuard(auth);
          } catch (signOutError) {
            console.error('Failed to sign out after user document creation failure:', signOutError);
            captureClientException(signOutError);
          }

          if (!isCurrent()) return;
          publish(null);
          return;
        }

        return;
      }

      creating = false;
      // 新規作成直後も既存ユーザーと同じ確定済みスナップショットから一度だけ登録する。
      const parsed = v.safeParse(userDocumentSchema, snap.data());
      if (!parsed.success || parsed.output.id !== authUser.uid) {
        failToRead(new Error('アカウントの形式が正しくありません'));
        return;
      }
      const data = parsed.output;

      if (data.stripeCustomerId === '') {
        createCustomer().catch((error) => {
          console.error('Failed to create Stripe customer:', error);
          captureClientException(error);
        });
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
