import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { list as storageList, ref as storageRef } from 'firebase/storage';

import {
  CCFOLIA_CHARACTER_SAVE_LIMIT_FREE,
  MAX_CCFOLIA_CHARACTER_COMMANDS_LENGTH,
  MAX_CCFOLIA_CHARACTER_EXTERNAL_URL_LENGTH,
  MAX_CCFOLIA_CHARACTER_MEMO_LENGTH,
  MAX_CCFOLIA_CHARACTER_NAME_LENGTH,
  MAX_CCFOLIA_CHARACTER_PARAMS,
  MAX_CCFOLIA_CHARACTER_STATUSES,
} from '@/features/ccfolia/model';
import { SAVE_ANALYSIS_LIMIT_FREE, systemIds } from '@/features/log-analysis/model';
import { MAX_DISPLAY_NAME_LENGTH } from '@/features/user/displayName';

import {
  analysisDoc,
  ccfoliaCharacterDoc,
  deleteAnalysisWithCountSync,
  deleteCcfoliaCharacterWithCountSync,
  ownerSnapshot,
  saveAnalysisWithCountSync,
  saveCcfoliaCharacterWithCountSync,
  seed,
  seedAnalysis,
  seedCharacter,
  seedUser,
  userDoc,
} from './test/firestore-fixtures';
import { setupRulesTestEnvironment, type TestFirestore } from './test/rules-test-environment';

describe('Firebase セキュリティルール', () => {
  const emulator = setupRulesTestEnvironment();
  let ownerDb: TestFirestore;

  beforeEach(() => {
    ownerDb = emulator.firestore('user_1');
  });

  test('認証済みでも決済の処理済み記録を作成、閲覧、改変、削除できない', async () => {
    const path = 'stripeWebhookEvents/evt_example';
    const receipt = doc(ownerDb, path);
    await assertFails(setDoc(receipt, { processedAt: serverTimestamp() }));
    await emulator.seedFirestore(seed(path, { processedAt: Timestamp.now() }));
    await assertFails(getDoc(receipt));
    await assertFails(getDocs(collection(ownerDb, 'stripeWebhookEvents')));
    await assertFails(updateDoc(receipt, { processedAt: serverTimestamp() }));
    await assertFails(deleteDoc(receipt));
  });

  describe('users', () => {
    test.each([
      '',
      ' ',
      '　',
      ' 先頭',
      '末尾　',
      '\u00a0前',
      '後\n',
      'あ'.repeat(MAX_DISPLAY_NAME_LENGTH + 1),
      '🎲'.repeat(MAX_DISPLAY_NAME_LENGTH + 1),
    ])('前後に空白がある名前と上限を超えた名前を登録・変更時に拒否する %j', async (name) => {
      const user = doc(ownerDb, 'users/user_1');
      await assertFails(setDoc(user, userDoc({ name })));
      await emulator.seedFirestore(seedUser());
      await assertFails(updateDoc(user, { name }));
    });

    test('空白で区切った名前と絵文字だけで上限ちょうどの名前を保存できる', async () => {
      const user = doc(ownerDb, 'users/user_1');
      await assertSucceeds(setDoc(user, userDoc({ name: '山田　太郎' })));
      await assertSucceeds(updateDoc(user, { name: '🎲'.repeat(MAX_DISPLAY_NAME_LENGTH) }));
    });

    test('名前の変更を伴わない更新は既存の空欄を保持できる', async () => {
      await emulator.seedFirestore(seed('users/user_1', userDoc({ name: '' })));
      const user = doc(ownerDb, 'users/user_1');
      await assertSucceeds(updateDoc(user, { avatarUrl: 'new-avatar' }));
      expect((await getDoc(user)).data()?.name).toBe('');
      await assertSucceeds(updateDoc(user, { name: '新しい名前' }));
    });

    test('本人は自分のユーザードキュメントを作成・取得できる', async () => {
      await assertSucceeds(setDoc(doc(ownerDb, 'users/user_1'), userDoc()));
      await assertSucceeds(getDoc(doc(ownerDb, 'users/user_1')));
    });

    test('アバターなしでも自分のユーザードキュメントを作成できる', async () => {
      const { avatarUrl: _avatarUrl, ...documentWithoutAvatar } = userDoc();

      await assertSucceeds(setDoc(doc(ownerDb, 'users/user_1'), documentWithoutAvatar));
    });

    test('ドキュメント ID と data.id が一致しない作成は拒否される', async () => {
      await assertFails(setDoc(doc(ownerDb, 'users/user_1'), userDoc({ id: 'other_user' })));
    });

    test('他人のユーザードキュメントは取得・更新できない', async () => {
      await emulator.seedFirestore(seedUser());

      const otherDb = emulator.firestore('user_2');

      await assertFails(getDoc(doc(otherDb, 'users/user_1')));
      await assertFails(
        updateDoc(doc(otherDb, 'users/user_1'), {
          name: 'Mallory',
          updatedAt: Timestamp.fromDate(new Date('2026-03-18T01:00:00.000Z')),
        }),
      );
    });

    test('悪意のあるクライアントが任意の stripeCustomerId でユーザードキュメントを作成できない', async () => {
      const maliciousDb = emulator.firestore('user_malicious');

      await assertFails(
        setDoc(doc(maliciousDb, 'users/user_malicious'), userDoc({ stripeCustomerId: 'cus_stolen_id_123' })),
      );
    });

    test('本人でも plan と Stripe の ID は直接変更できない', async () => {
      await emulator.seedFirestore(seedUser());

      await assertFails(
        updateDoc(doc(ownerDb, 'users/user_1'), {
          plan: 'pro',
          updatedAt: Timestamp.fromDate(new Date('2026-03-18T01:00:00.000Z')),
        }),
      );

      await assertFails(
        updateDoc(doc(ownerDb, 'users/user_1'), {
          stripeCustomerId: 'cus_hacked',
          updatedAt: Timestamp.fromDate(new Date('2026-03-18T01:00:00.000Z')),
        }),
      );

      await assertFails(
        updateDoc(doc(ownerDb, 'users/user_1'), {
          stripeSubscriptionId: 'sub_hacked',
          updatedAt: Timestamp.fromDate(new Date('2026-03-18T01:00:00.000Z')),
        }),
      );
    });
  });

  describe('ccfoliaCharacters', () => {
    test('本人はキャラクターを作成・一覧取得・更新・削除できる', async () => {
      await emulator.seedFirestore(seedUser());

      const characterRef = doc(ownerDb, 'users/user_1/ccfoliaCharacters/c1');

      await assertSucceeds(
        saveCcfoliaCharacterWithCountSync(ownerDb, 'user_1', 'c1', {
          clipboardExtensions: { angle: 90, secret: true, owner: null },
        }),
      );
      await assertSucceeds(getDoc(characterRef));
      await assertSucceeds(getDocs(query(collection(ownerDb, 'users/user_1/ccfoliaCharacters'), limit(50))));
      await assertSucceeds(
        updateDoc(characterRef, {
          name: '探索者A（更新）',
          initiative: null,
          revision: 2,
          updatedAt: serverTimestamp(),
        }),
      );
      await assertSucceeds(deleteCcfoliaCharacterWithCountSync(ownerDb, 'user_1', 'c1'));
    });

    test('保存件数がない旧ユーザーも初回保存時にカウンターを追加できる', async () => {
      const {
        ccfoliaCharacterCount: _ccfoliaCharacterCount,
        ccfoliaCharacterCountSyncCharacterId: _ccfoliaCharacterCountSyncCharacterId,
        ...legacyUser
      } = userDoc();
      await emulator.seedFirestore(seed('users/user_1', legacyUser));

      await assertSucceeds(saveCcfoliaCharacterWithCountSync(ownerDb, 'user_1', 'c1'));

      const savedUser = await getDoc(doc(ownerDb, 'users/user_1'));
      expect(savedUser.data()?.ccfoliaCharacterCount).toBe(1);
    });

    test('未ログインユーザーと他人は読み書きできない', async () => {
      await emulator.seedFirestore(seedUser('user_1', { ccfoliaCharacterCount: 1 }), seedCharacter('c1'));

      const anonymousDb = emulator.anonymousFirestore();
      const otherDb = emulator.firestore('user_2');

      await assertFails(getDoc(doc(anonymousDb, 'users/user_1/ccfoliaCharacters/c1')));
      await assertFails(getDocs(query(collection(otherDb, 'users/user_1/ccfoliaCharacters'), limit(50))));
      await assertFails(setDoc(doc(otherDb, 'users/user_1/ccfoliaCharacters/c2'), ccfoliaCharacterDoc('c2')));
    });

    test('不正な形式と createdAt の変更は拒否される', async () => {
      await emulator.seedFirestore(seedUser());

      const characterRef = doc(ownerDb, 'users/user_1/ccfoliaCharacters/c1');

      await assertFails(saveCcfoliaCharacterWithCountSync(ownerDb, 'user_1', 'c1', { id: 'different-id' }));
      await assertFails(saveCcfoliaCharacterWithCountSync(ownerDb, 'user_1', 'c1', { unexpected: true }));
      await assertFails(
        saveCcfoliaCharacterWithCountSync(ownerDb, 'user_1', 'c1', {
          clipboardExtensions: { secret: 'true', unexpected: true },
        }),
      );
      await assertSucceeds(saveCcfoliaCharacterWithCountSync(ownerDb, 'user_1', 'c1'));
      await assertFails(
        updateDoc(characterRef, {
          createdAt: Timestamp.fromDate(new Date('2026-03-19T00:00:00.000Z')),
          revision: 2,
          updatedAt: serverTimestamp(),
        }),
      );
    });

    test('非有限数は保存されない', async () => {
      await emulator.seedFirestore(seedUser());

      const invalidOverrides = [
        { initiative: Number.POSITIVE_INFINITY },
        { initiative: Number.NaN },
        { clipboardExtensions: { angle: Number.NEGATIVE_INFINITY } },
        { clipboardExtensions: { width: Number.NaN } },
        { clipboardExtensions: { height: Number.POSITIVE_INFINITY } },
      ];

      for (const overrides of invalidOverrides) {
        await assertFails(saveCcfoliaCharacterWithCountSync(ownerDb, 'user_1', 'invalid-number', overrides));
      }
      await assertSucceeds(
        saveCcfoliaCharacterWithCountSync(ownerDb, 'user_1', 'finite-number', {
          initiative: Number.MAX_VALUE,
          clipboardExtensions: { angle: -90, width: 2, height: 3 },
        }),
      );
    });

    test('一覧取得には50件以下の limit が必要', async () => {
      await emulator.seedFirestore(seedUser());

      const characters = collection(ownerDb, 'users/user_1/ccfoliaCharacters');

      await assertFails(getDocs(characters));
      await assertFails(getDocs(query(characters, limit(51))));
      await assertSucceeds(getDocs(query(characters, limit(50))));
    });

    test('親ユーザーとカウンタ同期がなければ作成・削除できない', async () => {
      await assertFails(saveCcfoliaCharacterWithCountSync(ownerDb, 'user_1', 'c1'));

      await emulator.seedFirestore(seedUser());

      const characterRef = doc(ownerDb, 'users/user_1/ccfoliaCharacters/c1');
      await assertFails(
        setDoc(characterRef, {
          ...ccfoliaCharacterDoc('c1'),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
      await assertSucceeds(saveCcfoliaCharacterWithCountSync(ownerDb, 'user_1', 'c1'));
      await assertFails(deleteDoc(characterRef));
    });

    test('読み込めない保存データもカウンタ同期で削除できる', async () => {
      await emulator.seedFirestore(
        seedUser('user_1', { ccfoliaCharacterCount: 1 }),
        seed('users/user_1/ccfoliaCharacters/broken', {
          schemaVersion: 999,
          unsupported: true,
        }),
      );

      await assertSucceeds(deleteCcfoliaCharacterWithCountSync(ownerDb, 'user_1', 'broken'));
    });

    test('無料プランはアプリの保存上限まで駒を作成でき、次の1件は拒否される', async () => {
      await emulator.seedFirestore(
        seedUser('user_1', { ccfoliaCharacterCount: CCFOLIA_CHARACTER_SAVE_LIMIT_FREE - 1 }),
      );

      await assertSucceeds(saveCcfoliaCharacterWithCountSync(ownerDb, 'user_1', 'last'));
      await assertFails(saveCcfoliaCharacterWithCountSync(ownerDb, 'user_1', 'over'));
    });

    const text = (length: number) => 'a'.repeat(length);
    test.each([
      ['name', MAX_CCFOLIA_CHARACTER_NAME_LENGTH, text],
      ['memo', MAX_CCFOLIA_CHARACTER_MEMO_LENGTH, text],
      ['externalUrl', MAX_CCFOLIA_CHARACTER_EXTERNAL_URL_LENGTH, text],
      ['commands', MAX_CCFOLIA_CHARACTER_COMMANDS_LENGTH, text],
      [
        'status',
        MAX_CCFOLIA_CHARACTER_STATUSES,
        (length: number) => Array.from({ length }, () => ({ label: 'HP', value: 1, max: 2 })),
      ],
      [
        'params',
        MAX_CCFOLIA_CHARACTER_PARAMS,
        (length: number) => Array.from({ length }, () => ({ label: 'STR', value: '10' })),
      ],
    ] as const)('駒の%sはアプリの上限まで保存でき、1つ超えると拒否される', async (field, max, create) => {
      await emulator.seedFirestore(seedUser('user_1', { plan: 'pro' }));
      await assertSucceeds(saveCcfoliaCharacterWithCountSync(ownerDb, 'user_1', 'ok', { [field]: create(max) }));
      await assertFails(saveCcfoliaCharacterWithCountSync(ownerDb, 'user_1', 'over', { [field]: create(max + 1) }));
    });

    test('PROプランは無料枠を超えても駒を作成できる', async () => {
      await emulator.seedFirestore(seedUser('pro_user', { plan: 'pro', ccfoliaCharacterCount: 100 }));

      const proDb = emulator.firestore('pro_user');
      await assertSucceeds(saveCcfoliaCharacterWithCountSync(proDb, 'pro_user', 'c101'));
    });

    test('stale revision とクライアント指定時刻は拒否される', async () => {
      await emulator.seedFirestore(seedUser('user_1', { ccfoliaCharacterCount: 1 }), seedCharacter('c1'));

      const characterRef = doc(ownerDb, 'users/user_1/ccfoliaCharacters/c1');

      await assertFails(updateDoc(characterRef, { name: 'stale', revision: 1, updatedAt: serverTimestamp() }));
      await assertFails(
        updateDoc(characterRef, {
          name: 'client time',
          revision: 2,
          updatedAt: Timestamp.fromDate(new Date('2026-03-19T00:00:00.000Z')),
        }),
      );
    });
  });

  describe('analyses', () => {
    beforeEach(async () => {
      await emulator.seedFirestore(seedUser());
    });

    test('所有者は正しい形式の解析ドキュメントを作成できる', async () => {
      await assertSucceeds(saveAnalysisWithCountSync(ownerDb, 'user_1', 'a1'));
    });

    test('アバターなしでも解析ドキュメントを作成できる', async () => {
      const { avatarUrl: _userAvatarUrl, ...userWithoutAvatar } = userDoc();
      const { avatarUrl: _ownerAvatarUrl, ...ownerWithoutAvatar } = ownerSnapshot();
      await emulator.seedFirestore(seed('users/user_1', userWithoutAvatar));

      await assertSucceeds(
        saveAnalysisWithCountSync(ownerDb, 'user_1', 'a1', {
          owner: ownerWithoutAvatar,
        }),
      );
    });

    test.each(systemIds)('対応するゲーム %s の解析ドキュメントを作成できる', async (systemId) => {
      await assertSucceeds(saveAnalysisWithCountSync(ownerDb, 'user_1', 'a1', { systemId }));
    });

    test('owner スナップショットが users と不一致なら作成できない', async () => {
      await assertFails(
        saveAnalysisWithCountSync(ownerDb, 'user_1', 'a1', {
          owner: ownerSnapshot({ name: 'Tampered Name' }),
        }),
      );
    });

    test('無料プランはアプリの保存上限まで解析を作成でき、次の1件は拒否される', async () => {
      await emulator.seedFirestore(seedUser('free_user'));
      const freeUserDb = emulator.firestore('free_user');

      for (let i = 0; i < SAVE_ANALYSIS_LIMIT_FREE; i++) {
        await assertSucceeds(saveAnalysisWithCountSync(freeUserDb, 'free_user', 'a' + i));
      }
      await assertFails(saveAnalysisWithCountSync(freeUserDb, 'free_user', 'over'));
    });

    test('PROプランは無料枠を超えても解析を作成できる', async () => {
      await emulator.seedFirestore(seedUser('pro_user', { plan: 'pro' }));

      const proUserDb = emulator.firestore('pro_user');
      const proOwner = { owner: ownerSnapshot({ id: 'pro_user', plan: 'pro' }) };

      await assertSucceeds(saveAnalysisWithCountSync(proUserDb, 'pro_user', 'a1', proOwner));
      await assertSucceeds(saveAnalysisWithCountSync(proUserDb, 'pro_user', 'a2', proOwner));
      await assertSucceeds(saveAnalysisWithCountSync(proUserDb, 'pro_user', 'a3', proOwner));
      await assertSucceeds(saveAnalysisWithCountSync(proUserDb, 'pro_user', 'a4', proOwner));
    });

    test('カウンタ同期なしの単独作成は拒否される', async () => {
      await assertFails(setDoc(doc(ownerDb, 'analyses/a1'), analysisDoc('a1', 'user_1')));
    });

    test('解析を削除せず analysisCount だけ減らす更新は拒否される', async () => {
      await emulator.seedFirestore(seedUser('user_1', { analysisCount: 1 }), seedAnalysis('a1'));

      await assertFails(
        updateDoc(doc(ownerDb, 'users/user_1'), {
          analysisCount: 0,
          analysisCountSyncAnalysisId: 'a1',
          updatedAt: Timestamp.fromDate(new Date('2026-03-18T03:00:00.000Z')),
        }),
      );
    });

    test('全体集計がない解析ドキュメントの作成は拒否される', async () => {
      await assertFails(saveAnalysisWithCountSync(ownerDb, 'user_1', 'a1', { characterResults: [] }));
    });

    test('削除時にカウンタ同期がなければ拒否される', async () => {
      await emulator.seedFirestore(seedUser('user_1', { analysisCount: 1 }), seedAnalysis('a1'));

      await assertFails(deleteDoc(doc(ownerDb, 'analyses/a1')));
      await assertSucceeds(deleteAnalysisWithCountSync(ownerDb, 'user_1', 'a1'));
    });

    test('可視性設定に応じて読み取り可否が制御される', async () => {
      await emulator.seedFirestore(
        seedUser('owner'),
        seedAnalysis('private1', 'owner', { visibilityLevel: 'private' }),
        seedAnalysis('unlisted1', 'owner', { visibilityLevel: 'unlisted' }),
        seedAnalysis('public1', 'owner', { visibilityLevel: 'public' }),
      );

      const anonDb = emulator.anonymousFirestore();

      await assertFails(getDoc(doc(anonDb, 'analyses/private1')));
      await assertSucceeds(getDoc(doc(anonDb, 'analyses/unlisted1')));
      await assertSucceeds(getDoc(doc(anonDb, 'analyses/public1')));
    });

    test('未認証ユーザーは public の一覧を取得できない', async () => {
      await emulator.seedFirestore(seedUser('owner'), seedAnalysis('public1', 'owner', { visibilityLevel: 'public' }));

      const anonDb = emulator.anonymousFirestore();

      await assertFails(getDocs(query(collection(anonDb, 'analyses'), where('visibilityLevel', '==', 'public'))));
    });

    test('認証済みの非所有者は public のみ一覧取得できる', async () => {
      await emulator.seedFirestore(
        seedUser('owner'),
        seedAnalysis('private1', 'owner', { visibilityLevel: 'private' }),
        seedAnalysis('unlisted1', 'owner', { visibilityLevel: 'unlisted' }),
        seedAnalysis('public1', 'owner', { visibilityLevel: 'public' }),
      );

      const viewerDb = emulator.firestore('viewer');

      await assertSucceeds(getDocs(query(collection(viewerDb, 'analyses'), where('visibilityLevel', '==', 'public'))));
      await assertFails(getDocs(query(collection(viewerDb, 'analyses'), where('visibilityLevel', '==', 'unlisted'))));
      await assertFails(getDocs(query(collection(viewerDb, 'analyses'), where('visibilityLevel', '==', 'private'))));
      await assertFails(getDocs(collection(viewerDb, 'analyses')));
    });

    test('所有者は公開範囲にかかわらず自分の解析を一覧取得できる', async () => {
      await emulator.seedFirestore(
        seedUser('owner'),
        seedAnalysis('private1', 'owner', { visibilityLevel: 'private' }),
        seedAnalysis('unlisted1', 'owner', { visibilityLevel: 'unlisted' }),
        seedAnalysis('public1', 'owner', { visibilityLevel: 'public' }),
      );

      const ownerDb = emulator.firestore('owner');
      const result = await assertSucceeds(
        getDocs(query(collection(ownerDb, 'analyses'), where('ownerUid', '==', 'owner'))),
      );

      expect(result.docs.map((document) => document.id).sort()).toEqual(['private1', 'public1', 'unlisted1']);
    });

    test('所有者でも許可されたメタ項目のみ更新できる', async () => {
      await emulator.seedFirestore(seedAnalysis('a1'));

      await assertSucceeds(
        updateDoc(doc(ownerDb, 'analyses/a1'), {
          title: 'Updated title',
          visibilityLevel: 'public',
          showRecordDetails: true,
          sessionDate: Timestamp.fromDate(new Date('2026-03-17T00:00:00.000Z')),
          updatedAt: Timestamp.fromDate(new Date('2026-03-18T02:00:00.000Z')),
        }),
      );

      await assertFails(
        updateDoc(doc(ownerDb, 'analyses/a1'), {
          sessionDate: null,
          updatedAt: Timestamp.fromDate(new Date('2026-03-18T02:10:00.000Z')),
        }),
      );

      await assertFails(
        updateDoc(doc(ownerDb, 'analyses/a1'), {
          ownerUid: 'user_2',
        }),
      );
    });
  });

  describe('analysisRecords', () => {
    test('Firestore コレクションへのアクセスはすべて拒否される', async () => {
      await emulator.seedFirestore(seedUser('owner'), seedAnalysis('a1', 'owner'));

      const ownerDb = emulator.firestore('owner');

      await assertFails(
        setDoc(doc(ownerDb, 'analysisRecords/a1'), {
          analysisId: 'a1',
          ownerUid: 'owner',
          isPublic: false,
        }),
      );
      await assertFails(getDoc(doc(ownerDb, 'analysisRecords/a1')));
      await assertFails(deleteDoc(doc(ownerDb, 'analysisRecords/a1')));
    });
  });

  describe('users と analyses の同期', () => {
    beforeEach(async () => {
      await emulator.seedFirestore(seedUser(), seedAnalysis('a1'));
    });

    test('name/avatarUrl 更新後に analyses.owner を batch で同期更新できる', async () => {
      await emulator.seedFirestore(seedAnalysis('a2', 'user_1', { title: 'Session 2' }));

      const updatedAt = Timestamp.fromDate(new Date('2026-03-18T04:00:00.000Z'));

      const userBatch = writeBatch(ownerDb);
      userBatch.update(doc(ownerDb, 'users/user_1'), {
        name: 'Alice Updated',
        avatarUrl: 'https://example.com/avatar-updated.png',
        updatedAt,
      });
      await assertSucceeds(userBatch.commit());

      const analysesBatch = writeBatch(ownerDb);
      analysesBatch.update(doc(ownerDb, 'analyses/a1'), {
        owner: ownerSnapshot({
          name: 'Alice Updated',
          avatarUrl: 'https://example.com/avatar-updated.png',
          updatedAt,
        }),
        updatedAt,
      });
      analysesBatch.update(doc(ownerDb, 'analyses/a2'), {
        owner: ownerSnapshot({
          name: 'Alice Updated',
          avatarUrl: 'https://example.com/avatar-updated.png',
          updatedAt,
        }),
        updatedAt,
      });
      await assertSucceeds(analysesBatch.commit());
    });

    test('users のみ更新する batch は許可される', async () => {
      const batch = writeBatch(ownerDb);
      batch.update(doc(ownerDb, 'users/user_1'), {
        name: 'Alice Updated',
        avatarUrl: 'https://example.com/avatar-updated.png',
        updatedAt: Timestamp.fromDate(new Date('2026-03-18T04:10:00.000Z')),
      });
      await assertSucceeds(batch.commit());
    });

    test('analyses.owner のみ更新して users 同期がない batch は拒否される', async () => {
      const batch = writeBatch(ownerDb);
      batch.update(doc(ownerDb, 'analyses/a1'), {
        owner: ownerSnapshot({
          name: 'Alice Updated',
          avatarUrl: 'https://example.com/avatar-updated.png',
          updatedAt: Timestamp.fromDate(new Date('2026-03-18T04:20:00.000Z')),
        }),
        updatedAt: Timestamp.fromDate(new Date('2026-03-18T04:20:00.000Z')),
      });
      await assertFails(batch.commit());
    });

    test('updateName 相当(users.name + analyses.owner.name 同時更新)は許可される', async () => {
      await emulator.seedFirestore(seedAnalysis('a2', 'user_1', { title: 'Session 2' }));

      const updatedAt = Timestamp.fromDate(new Date('2026-03-18T04:30:00.000Z'));

      const batch = writeBatch(ownerDb);
      batch.set(doc(ownerDb, 'users/user_1'), { name: 'Alice Updated', updatedAt }, { merge: true });
      batch.set(
        doc(ownerDb, 'analyses/a1'),
        {
          owner: ownerSnapshot({
            name: 'Alice Updated',
            updatedAt,
          }),
          updatedAt,
        },
        { merge: true },
      );
      batch.set(
        doc(ownerDb, 'analyses/a2'),
        {
          owner: ownerSnapshot({
            name: 'Alice Updated',
            updatedAt,
          }),
          updatedAt,
        },
        { merge: true },
      );

      await assertSucceeds(batch.commit());
    });

    test('updateAvatarUrl 相当(users.avatarUrl + analyses.owner.avatarUrl 同時更新)は許可される', async () => {
      await emulator.seedFirestore(seedAnalysis('a2', 'user_1', { title: 'Session 2' }));

      const updatedAt = Timestamp.fromDate(new Date('2026-03-18T04:40:00.000Z'));

      const batch = writeBatch(ownerDb);
      batch.set(
        doc(ownerDb, 'users/user_1'),
        {
          avatarUrl: 'https://example.com/avatar-updated.png',
          updatedAt,
        },
        { merge: true },
      );
      batch.set(
        doc(ownerDb, 'analyses/a1'),
        {
          owner: ownerSnapshot({
            avatarUrl: 'https://example.com/avatar-updated.png',
            updatedAt,
          }),
          updatedAt,
        },
        { merge: true },
      );
      batch.set(
        doc(ownerDb, 'analyses/a2'),
        {
          owner: ownerSnapshot({
            avatarUrl: 'https://example.com/avatar-updated.png',
            updatedAt,
          }),
          updatedAt,
        },
        { merge: true },
      );

      await assertSucceeds(batch.commit());
    });

    describe('プラン変更後', () => {
      // 課金サーバーは users.plan だけを書き換えるため、変更前に保存した解析の owner.plan は古いまま残る。
      beforeEach(async () => {
        await emulator.seedFirestore(seedUser('user_1', { plan: 'pro' }));
      });

      test('変更前に保存した解析のメタ項目を更新できる', async () => {
        await assertSucceeds(
          updateDoc(doc(ownerDb, 'analyses/a1'), {
            title: 'Updated title',
            visibilityLevel: 'private',
            updatedAt: Timestamp.fromDate(new Date('2026-03-18T05:00:00.000Z')),
          }),
        );
      });

      test('プロフィール更新では owner を現在のプランへ揃えて同期できる', async () => {
        const updatedAt = Timestamp.fromDate(new Date('2026-03-18T05:10:00.000Z'));

        const batch = writeBatch(ownerDb);
        batch.set(doc(ownerDb, 'users/user_1'), { name: 'Alice Updated', updatedAt }, { merge: true });
        batch.set(
          doc(ownerDb, 'analyses/a1'),
          { owner: ownerSnapshot({ name: 'Alice Updated', plan: 'pro', updatedAt }), updatedAt },
          { merge: true },
        );
        await assertSucceeds(batch.commit());
      });

      test('古いプランのまま owner を同期する更新は拒否される', async () => {
        const updatedAt = Timestamp.fromDate(new Date('2026-03-18T05:20:00.000Z'));

        const batch = writeBatch(ownerDb);
        batch.set(doc(ownerDb, 'users/user_1'), { name: 'Alice Updated', updatedAt }, { merge: true });
        batch.set(
          doc(ownerDb, 'analyses/a1'),
          { owner: ownerSnapshot({ name: 'Alice Updated', updatedAt }), updatedAt },
          { merge: true },
        );
        await assertFails(batch.commit());
      });
    });
  });

  describe('Storage セキュリティルール', () => {
    let ownerStorage: ReturnType<typeof emulator.storage>;

    beforeEach(() => {
      ownerStorage = emulator.storage('owner');
    });

    describe('avatars', () => {
      const path = 'avatars/owner/avatar';
      const limit = 1024 * 1024;
      test('本人は1MiB以下の画像を保存・変更・削除でき、誰でも個別に参照できるが一覧は取得できない', async () => {
        const file = ownerStorage.ref(path);
        await assertSucceeds(file.put(new Uint8Array(limit), { contentType: 'image/png' }).then(() => undefined));
        for (const type of ['image/jpeg', 'image/jpg', 'image/webp']) {
          await assertSucceeds(file.put(new Uint8Array(32), { contentType: type }).then(() => undefined));
        }
        for (const viewer of [ownerStorage, emulator.anonymousStorage(), emulator.storage('other')]) {
          await assertSucceeds(viewer.ref(path).getMetadata());
          await assertFails(viewer.ref('avatars/owner').listAll());
        }
        await assertSucceeds(file.delete());
      });

      test('本人以外は作成・更新・削除できず、本人でも空・容量超過・未対応形式を保存できない', async () => {
        const file = ownerStorage.ref(path);
        const png = { contentType: 'image/png' };
        const data = new Uint8Array(8);
        for (const viewer of [emulator.anonymousStorage(), emulator.storage('other')]) {
          await assertFails(
            viewer
              .ref(path)
              .put(data, png)
              .then(() => undefined),
          );
        }
        await assertFails(file.put(new Uint8Array(0), png).then(() => undefined));
        await assertFails(file.put(new Uint8Array(limit + 1), png).then(() => undefined));
        await assertFails(file.put(data, { contentType: 'image/svg+xml' }).then(() => undefined));
        await assertSucceeds(file.put(data, png).then(() => undefined));
        await assertFails(file.updateMetadata({ contentType: 'text/html' }));
        for (const viewer of [emulator.anonymousStorage(), emulator.storage('other')]) {
          await assertFails(
            viewer
              .ref(path)
              .put(data, png)
              .then(() => undefined),
          );
          await assertFails(viewer.ref(path).delete());
        }
        expect(await file.getMetadata()).toMatchObject({ size: data.length, contentType: 'image/png' });
      });
    });

    describe('analysis-records', () => {
      test('解析本体がない場合も、公開設定の原文はパスからの直接取得だけを許可する', async () => {
        const path = 'analysis-records/owner/abcdefghijklmnopqrst';
        await assertSucceeds(
          ownerStorage
            .ref(path)
            .putString('{"characterRecords":[]}', 'raw', {
              contentType: 'application/json',
              customMetadata: { visibilityLevel: 'public', showRecordDetails: 'true' },
            })
            .then(() => undefined),
        );
        for (const viewer of [ownerStorage, emulator.anonymousStorage(), emulator.storage('other')]) {
          await assertSucceeds(viewer.ref(path).getMetadata());
          await assertFails(viewer.ref('analysis-records').listAll());
          await assertFails(viewer.ref('analysis-records/owner').listAll());
        }
      });

      test('原文がない場合は所有者だけが不存在を判別できる', async () => {
        const path = 'analysis-records/owner/missing';
        await expect(ownerStorage.ref(path).getMetadata()).rejects.toMatchObject({ code: 'storage/object-not-found' });
        for (const viewer of [emulator.anonymousStorage(), emulator.storage('other')]) {
          await expect(viewer.ref(path).getMetadata()).rejects.toMatchObject({ code: 'storage/unauthorized' });
        }
      });

      test('所有者は自分のパスへ JSON を書き込める', async () => {
        await assertSucceeds(
          ownerStorage
            .ref('analysis-records/owner/a1')
            .putString('{"characterRecords":[]}', 'raw', {
              contentType: 'application/json; charset=utf-8',
              customMetadata: {
                visibilityLevel: 'private',
                showRecordDetails: 'false',
              },
            })
            .then(() => undefined),
        );
      });

      test('他人のパスへの書き込みは拒否される', async () => {
        const otherStorage = emulator.storage('other');

        await assertFails(
          otherStorage
            .ref('analysis-records/owner/a1')
            .putString('{"characterRecords":[]}', 'raw', {
              contentType: 'application/json; charset=utf-8',
              customMetadata: {
                visibilityLevel: 'private',
                showRecordDetails: 'false',
              },
            })
            .then(() => undefined),
        );
      });

      test('公開設定 metadata がない書き込みは拒否される', async () => {
        await assertFails(
          ownerStorage
            .ref('analysis-records/owner/a1')
            .putString('{"characterRecords":[]}', 'raw', { contentType: 'application/json' })
            .then(() => undefined),
        );
      });

      test('metadata に visibilityLevel=public + showRecordDetails=true が埋め込まれている場合、他ユーザーも読み取りできる', async () => {
        const analysisId = 'storage_public_detail_true';

        await assertSucceeds(
          ownerStorage
            .ref(`analysis-records/owner/${analysisId}`)
            .putString('{"characterRecords":[]}', 'raw', {
              contentType: 'application/json; charset=utf-8',
              customMetadata: {
                visibilityLevel: 'public',
                showRecordDetails: 'true',
              },
            })
            .then(() => undefined),
        );

        const otherStorage = emulator.storage('other');
        await assertSucceeds(otherStorage.ref(`analysis-records/owner/${analysisId}`).getMetadata());
      });

      test('metadata に visibilityLevel=public + showRecordDetails=false が埋め込まれている場合、他ユーザーは読み取りできない', async () => {
        const analysisId = 'storage_public_detail_false';

        await assertSucceeds(
          ownerStorage
            .ref(`analysis-records/owner/${analysisId}`)
            .putString('{"characterRecords":[]}', 'raw', {
              contentType: 'application/json; charset=utf-8',
              customMetadata: {
                visibilityLevel: 'public',
                showRecordDetails: 'false',
              },
            })
            .then(() => undefined),
        );

        const anonStorage = emulator.anonymousStorage();
        await assertFails(anonStorage.ref(`analysis-records/owner/${analysisId}`).getMetadata());
      });

      test('metadata に visibilityLevel=unlisted + showRecordDetails=true が埋め込まれている場合、他ユーザーも読み取りできる', async () => {
        const analysisId = 'storage_unlisted_detail_true';

        await assertSucceeds(
          ownerStorage
            .ref(`analysis-records/owner/${analysisId}`)
            .putString('{"characterRecords":[]}', 'raw', {
              contentType: 'application/json; charset=utf-8',
              customMetadata: {
                visibilityLevel: 'unlisted',
                showRecordDetails: 'true',
              },
            })
            .then(() => undefined),
        );

        const otherStorage = emulator.storage('other');
        await assertSucceeds(otherStorage.ref(`analysis-records/owner/${analysisId}`).getMetadata());
      });

      test('metadata に visibilityLevel=private + showRecordDetails=true が埋め込まれている場合、他ユーザーは読み取りできない', async () => {
        const analysisId = 'storage_private_detail_true';

        await assertSucceeds(
          ownerStorage
            .ref(`analysis-records/owner/${analysisId}`)
            .putString('{"characterRecords":[]}', 'raw', {
              contentType: 'application/json; charset=utf-8',
              customMetadata: {
                visibilityLevel: 'private',
                showRecordDetails: 'true',
              },
            })
            .then(() => undefined),
        );

        const anonStorage = emulator.anonymousStorage();
        await assertFails(anonStorage.ref(`analysis-records/owner/${analysisId}`).getMetadata());
      });
    });

    describe('analysis-og-images', () => {
      test('存在しない共有画像と、他人の非公開画像の読み取り失敗は区別できる', async () => {
        const path = 'analysis-og-images/owner/missing';
        const reader = emulator.storage('other').ref(path);
        await expect(reader.getMetadata()).rejects.toMatchObject({ code: 'storage/object-not-found' });
        await assertFails(reader.updateMetadata({ customMetadata: { visibilityLevel: 'public' } }));
        await assertFails(reader.delete());
        await expect(reader.getMetadata()).rejects.toMatchObject({ code: 'storage/object-not-found' });
        await ownerStorage.ref(path).putString('data:image/png;base64,AA==', 'data_url', {
          contentType: 'image/png',
          customMetadata: { visibilityLevel: 'private' },
        });
        await expect(reader.getMetadata()).rejects.toMatchObject({ code: 'storage/unauthorized' });
        await assertFails(reader.delete());
        await assertSucceeds(ownerStorage.ref(path).getMetadata());
      });

      test('認証した本人だけが自分の保存先に画像を作成・変更・削除できる', async () => {
        const image = { contentType: 'image/png', customMetadata: { visibilityLevel: 'public' } };
        const path = 'analysis-og-images/owner/a1';
        const file = ownerStorage.ref(path);
        const other = emulator.storage('other').ref(path);
        const upload = (target: typeof file) => target.put(new Uint8Array(1), image).then(() => undefined);
        await assertFails(upload(ownerStorage.ref('analysis-og-images/a1')));
        await assertFails(upload(other));
        await assertSucceeds(upload(file));
        await assertFails(upload(other));
        await assertFails(other.updateMetadata({ customMetadata: { visibilityLevel: 'private' } }));
        await assertFails(other.delete());
        await assertSucceeds(file.updateMetadata({ customMetadata: { visibilityLevel: 'private' } }));
        await assertSucceeds(file.delete());
      });

      test('保存済み解析の画像は公開範囲を指定した1MiB未満のPNGに限る', async () => {
        const file = ownerStorage.ref('analysis-og-images/owner/a1');
        const upload = (size: number, type: string, visibilityLevel: string) =>
          file
            .put(new Uint8Array(size), { contentType: type, customMetadata: { visibilityLevel } })
            .then(() => undefined);
        await assertFails(upload(1, 'image/png', 'unknown'));
        await assertFails(upload(1, 'text/plain', 'public'));
        await assertFails(upload(1024 * 1024, 'image/png', 'public'));
        await assertSucceeds(upload(1024 * 1024 - 1, 'image/png', 'unlisted'));
        await assertSucceeds(emulator.anonymousStorage().ref(file.fullPath).getMetadata());
      });

      test('visibilityLevel=public なら他ユーザーが読み取りできる', async () => {
        const analysisId = 'og_public';

        await assertSucceeds(
          ownerStorage
            .ref(`analysis-og-images/owner/${analysisId}`)
            .putString('data:image/png;base64,AA==', 'data_url', {
              contentType: 'image/png',
              customMetadata: {
                visibilityLevel: 'public',
              },
            })
            .then(() => undefined),
        );

        const otherStorage = emulator.storage('other');
        await assertSucceeds(otherStorage.ref(`analysis-og-images/owner/${analysisId}`).getMetadata());
      });

      test('visibilityLevel=private なら他ユーザーは読み取りできない', async () => {
        const analysisId = 'og_private';

        await assertSucceeds(
          ownerStorage
            .ref(`analysis-og-images/owner/${analysisId}`)
            .putString('data:image/png;base64,AA==', 'data_url', {
              contentType: 'image/png',
              customMetadata: {
                visibilityLevel: 'private',
              },
            })
            .then(() => undefined),
        );

        const anonStorage = emulator.anonymousStorage();
        await assertFails(anonStorage.ref(`analysis-og-images/owner/${analysisId}`).getMetadata());
      });
    });

    describe('shared-images', () => {
      const imageId = '0123456789abcdefABCDEFghijklm-_0';
      const sharePath = 'shared-images/analyze-logs/' + imageId;
      const png = { contentType: 'image/png' };

      test('ログ解析のシェア画像は未ログインで作成・閲覧できる。上書き・削除・一覧取得は全員に禁止する', async () => {
        const storage = emulator.anonymousStorage();
        const image = storage.ref(sharePath);
        await assertSucceeds(image.put(new Uint8Array(1024 * 1024 - 1), png).then(() => undefined));
        for (const viewer of [storage, ownerStorage]) {
          const shared = viewer.ref(sharePath);
          await assertSucceeds(shared.getMetadata());
          await assertFails(shared.put(new Uint8Array(128), png).then(() => undefined));
          await assertFails(shared.updateMetadata({ contentType: 'image/png' }));
          await assertFails(shared.delete());
          await assertFails(viewer.ref('shared-images/analyze-logs').listAll());
        }
      });

      test('未ログインの作成範囲はログ解析の専用パスと32文字のIDに限定する', async () => {
        const storage = emulator.anonymousStorage();
        for (const path of [
          sharePath.slice(0, -1),
          sharePath + '0',
          sharePath.slice(0, -1) + '.',
          sharePath + '/more',
          'shared-images/another/' + imageId,
          'analysis-og-images/' + imageId,
          'avatars/guest/avatar',
        ])
          await assertFails(
            storage
              .ref(path)
              .put(new Uint8Array(128), png)
              .then(() => undefined),
          );
        await assertFails(
          storage
            .ref('analysis-records/guest/' + imageId)
            .putString('{}', 'raw', {
              contentType: 'application/json',
              customMetadata: { visibilityLevel: 'public', showRecordDetails: 'true' },
            })
            .then(() => undefined),
        );
      });
      test('ログ解析のシェア画像は空・1MiB以上・PNG以外・任意のメタデータ付きの作成を拒否する', async () => {
        const image = emulator.anonymousStorage().ref(sharePath);
        await assertFails(image.put(new Uint8Array(0), png).then(() => undefined));
        await assertFails(image.put(new Uint8Array(1024 * 1024), png).then(() => undefined));
        await assertFails(image.put(new Uint8Array(32), { contentType: 'image/jpeg' }).then(() => undefined));
        await assertFails(
          image.put(new Uint8Array(32), { ...png, customMetadata: { title: 'test' } }).then(() => undefined),
        );
      });

      test('ほかの区分では認証済みユーザーだけが PNG を書き込める', async () => {
        const anonStorage = emulator.anonymousStorage();

        await assertSucceeds(
          ownerStorage
            .ref('shared-images/log-analysis/authenticated.png')
            .putString('data:image/png;base64,AA==', 'data_url', { contentType: 'image/png' })
            .then(() => undefined),
        );
        await assertFails(
          anonStorage
            .ref('shared-images/log-analysis/anonymous.png')
            .putString('data:image/png;base64,AA==', 'data_url', { contentType: 'image/png' })
            .then(() => undefined),
        );
        await assertFails(
          ownerStorage
            .ref('shared-images/log-analysis/vector.svg')
            .putString('<svg></svg>', 'raw', { contentType: 'image/svg+xml' })
            .then(() => undefined),
        );
      });
    });

    describe('avatars', () => {
      test('所有者は 1MiB 以下の JPEG/PNG/WebP を書き込める', async () => {
        await assertSucceeds(
          ownerStorage
            .ref('avatars/owner/profile.png')
            .put(new Uint8Array(1 * 1024 * 1024), {
              contentType: 'image/png',
            })
            .then(() => undefined),
        );
      });

      test('1MiB を超える書き込みは拒否される', async () => {
        await assertFails(
          ownerStorage
            .ref('avatars/owner/too-large.png')
            .put(new Uint8Array(1 * 1024 * 1024 + 1), {
              contentType: 'image/png',
            })
            .then(() => undefined),
        );
      });

      test('非対応のファイル形式は拒否される', async () => {
        await assertFails(
          ownerStorage
            .ref('avatars/owner/unsupported.gif')
            .putString('gif-data', 'raw', {
              contentType: 'image/gif',
            })
            .then(() => undefined),
        );
      });
    });

    test('avatars と analysis-records と analysis-og-images の list 操作は拒否される', async () => {
      await assertSucceeds(
        ownerStorage
          .ref('avatars/owner')
          .putString('avatar', 'raw', {
            contentType: 'image/png',
          })
          .then(() => undefined),
      );
      await assertSucceeds(
        ownerStorage
          .ref('analysis-records/owner/a1')
          .putString('{"characterRecords":[]}', 'raw', {
            contentType: 'application/json; charset=utf-8',
            customMetadata: {
              visibilityLevel: 'private',
              showRecordDetails: 'false',
            },
          })
          .then(() => undefined),
      );
      await assertSucceeds(
        ownerStorage
          .ref('analysis-og-images/owner/a1')
          .putString('data:image/png;base64,AA==', 'data_url', {
            contentType: 'image/png',
            customMetadata: {
              ownerUid: 'owner',
              visibilityLevel: 'private',
            },
          })
          .then(() => undefined),
      );

      await assertFails(storageList(storageRef(ownerStorage, 'avatars')));
      await assertFails(storageList(storageRef(ownerStorage, 'analysis-records/owner')));
      await assertFails(storageList(storageRef(ownerStorage, 'analysis-og-images')));
      await assertFails(storageList(storageRef(ownerStorage, 'analysis-og-images/owner')));
    });
  });
});
