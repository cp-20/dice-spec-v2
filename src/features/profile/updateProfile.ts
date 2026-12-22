import {
  collection,
  deleteField,
  doc,
  type Firestore,
  getDocsFromServer,
  query,
  runTransaction,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import * as v from 'valibot';

import { MAX_DISPLAY_NAME_LENGTH, normalizeDisplayName } from '@/features/user/displayName';
import { publicUserSchema, toPublicUser, userDocumentSchema } from '@/features/user/firebase/schema';
import { FIREBASE_COLLECTIONS } from '@/shared/lib/firebase/collections';

import { splitProfileUpdateBatches } from './profileUpdateBatches';

type ProfileUpdate = { name: string } | { avatarUrl: string };

const savedOwnerSchema = v.strictObject(publicUserSchema.entries);

export const updateProfile = async (firestore: Firestore, uid: string, changes: ProfileUpdate) => {
  let profileUpdate = changes;
  if ('name' in changes) {
    const name = normalizeDisplayName(changes.name);
    if (!name) throw new Error(`表示名を1〜${MAX_DISPLAY_NAME_LENGTH}文字で入力してください`);
    profileUpdate = { name };
  }

  const userRef = doc(firestore, FIREBASE_COLLECTIONS.users, uid);
  const { remaining, owner, previousAvatarUrl } = await runTransaction(firestore, async (transaction) => {
    // 解析の追加・削除でも users が更新される。競合時は最新のプロフィールと同期対象を一緒に読み直す。
    const snapshot = await transaction.get(userRef);
    const me = v.parse(userDocumentSchema, snapshot.data());
    // oxlint-disable-next-line dice/read-saved -- トランザクションではクエリを読めない。同じクエリを購読する一覧とは画面が分かれている。
    const analyses = await getDocsFromServer(
      query(collection(firestore, FIREBASE_COLLECTIONS.analyses), where('ownerUid', '==', uid)),
    );

    const owner = { ...toPublicUser(me), ...profileUpdate, updatedAt: serverTimestamp() };
    // 再試行時は反映済みの作成者を再度書き換えない。余分なフィールドを含む旧データは公開項目だけで置き換える。
    const pending = analyses.docs.filter((analysis) => {
      const saved = v.safeParse(savedOwnerSchema, analysis.get('owner'));
      if (!saved.success) return true;
      const previous = saved.output;
      return (
        previous.id !== owner.id ||
        previous.name !== owner.name ||
        previous.avatarUrl !== owner.avatarUrl ||
        previous.plan !== owner.plan ||
        !previous.createdAt.isEqual(owner.createdAt)
      );
    });
    const [first, ...remaining] = splitProfileUpdateBatches(pending);
    // Rules はバージョンの競合より先に users と owner を照合する。両方に同じ値を書き、競合は再試行させる。
    const avatarUrl = owner.avatarUrl ?? (snapshot.get('avatarUrl') === null ? null : deleteField());
    transaction.update(userRef, { name: owner.name, avatarUrl, updatedAt: owner.updatedAt });
    for (const analysis of first) transaction.update(analysis.ref, { owner });
    return { remaining, owner, previousAvatarUrl: me.avatarUrl };
  });

  // 後続のバッチでは users を再更新しない。別端末の変更と一致しない owner は Rules が拒否する。
  for (const group of remaining) {
    const batch = writeBatch(firestore);
    for (const analysis of group) batch.update(analysis.ref, { owner });
    await batch.commit();
  }
  // トランザクションの再試行では、すでに新しいURLを読み取ることがある。
  return previousAvatarUrl === owner.avatarUrl ? undefined : previousAvatarUrl;
};
