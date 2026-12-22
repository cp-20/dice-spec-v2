import { readFileSync } from 'node:fs';

import { GoogleAuth } from 'google-auth-library';

import development from '../firebase/firebase-dev.json' with { type: 'json' };
import integration from '../firebase/firebase-integration.json' with { type: 'json' };
import production from '../firebase/firebase.json' with { type: 'json' };
import { clientEnv } from '../src/shared/lib/env';
import { FIREBASE_COLLECTIONS } from '../src/shared/lib/firebase/collections';

export type Options = { target: 'dev' | 'prod' | 'emulator'; apply: boolean };
export type FileMetadata = {
  name: string;
  updated: string;
  generation: string;
  metageneration: string;
  size: string;
  contentType: string;
  md5Hash?: string;
  metadata?: { ownerUid?: string; visibilityLevel?: string; showRecordDetails?: string };
};
export type SavedSettings = { ownerUid?: string; visibilityLevel?: string; showRecordDetails?: boolean };
type FoundAnalysis = {
  name: string;
  fields?: {
    ownerUid?: { stringValue?: string };
    visibilityLevel?: { stringValue?: string };
    showRecordDetails?: { booleanValue?: boolean };
  };
};

// 解析の保存に使うFirestoreの自動IDだけを保守対象にする。
export const isAnalysisId = (id: string) => /^[A-Za-z0-9]{20}$/.test(id);

export const parseArguments = ([target, flag, ...rest]: string[]): Options => {
  if ((target !== 'dev' && target !== 'prod') || (flag !== undefined && flag !== '--apply') || rest.length) {
    throw new Error('引数は <dev|prod> [--apply] を指定してください');
  }
  return { target, apply: flag === '--apply' };
};

// 誤った DB とバケットを照合すると全件が削除候補になる。接続先はデプロイ設定から一組で選ぶ。
const connection = (target: Options['target']) => {
  if (target === 'emulator') {
    const { firestore, storage } = integration.emulators;
    return {
      project: clientEnv.firebaseProjectId,
      database: '(default)',
      bucket: clientEnv.firebaseStorageBucket,
      firestore: 'http://' + firestore.host + ':' + firestore.port,
      storage: 'http://' + storage.host + ':' + storage.port,
      headers: () => new Headers({ Authorization: 'Bearer owner' }),
    };
  }
  const targets = JSON.parse(readFileSync(new URL('../firebase/.firebaserc', import.meta.url), 'utf8')).targets;
  const projects = Object.keys(targets);
  if (projects.length !== 1) throw new Error('Firebase の対象プロジェクトを一意に決定できません');
  const project = projects[0];
  const config = target === 'dev' ? development : production;
  const database = config.firestore.database;
  const buckets = targets[project].storage[config.storage.target];
  if (buckets.length !== 1 || buckets[0] !== database) throw new Error('データベースと保存先が一致しません');
  const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] });
  return {
    project,
    database,
    bucket: buckets[0],
    firestore: 'https://firestore.googleapis.com',
    storage: 'https://storage.googleapis.com/storage/v1',
    headers: () => auth.getRequestHeaders(),
  };
};

export const openAnalysisFiles = (target: Options['target']) => {
  const { headers, project, database, bucket, firestore, storage } = connection(target);
  const documents = `projects/${project}/databases/${database}/documents`;
  const objects = `${storage}/b/${bucket}/o`;
  const request = async (url: string, init: RequestInit = {}, allowMissing = false) => {
    const options = await headers();
    if (init.body) options.set('Content-Type', 'application/json');
    const response = await fetch(url, {
      ...init,
      cache: 'no-store',
      headers: options,
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok && !(allowMissing && response.status === 404))
      throw new Error(`保存先との照合に失敗しました (HTTP ${response.status})`);
    return response;
  };
  async function* pages(prefix: string, pageSize: number) {
    let pageToken: string | undefined;
    do {
      const query = new URLSearchParams({
        prefix,
        maxResults: String(pageSize),
        fields:
          'items(name,generation,metageneration,updated,size,contentType,md5Hash,metadata/ownerUid,metadata/visibilityLevel,metadata/showRecordDetails),nextPageToken',
      });
      if (pageToken) query.set('pageToken', pageToken);
      const page: { items?: FileMetadata[]; nextPageToken?: string } = await (
        await request(objects + '?' + query)
      ).json();
      pageToken = page.nextPageToken;
      yield page.items ?? [];
    } while (pageToken);
  }
  const readAnalyses = async (ids: string[]) => {
    const nameOf = (id: string) => `${documents}/${FIREBASE_COLLECTIONS.analyses}/${id}`;
    const response = await request(`${firestore}/v1/${documents}:batchGet`, {
      method: 'POST',
      body: JSON.stringify({
        documents: ids.map(nameOf),
        mask: { fieldPaths: ['ownerUid', 'visibilityLevel', 'showRecordDetails'] },
      }),
    });
    const results: { found?: FoundAnalysis; missing?: string }[] = await response.json();
    const settings = new Map<string | undefined, SavedSettings | null>(
      results.map(({ found, missing }) => [
        found?.name ?? missing,
        found
          ? {
              ownerUid: found.fields?.ownerUid?.stringValue,
              visibilityLevel: found.fields?.visibilityLevel?.stringValue,
              showRecordDetails: found.fields?.showRecordDetails?.booleanValue,
            }
          : null,
      ]),
    );
    return new Map(
      ids.map((id) => {
        const saved = settings.get(nameOf(id));
        // 取得失敗や応答の欠落を「存在しない」と解釈しない。応答順もリクエスト順とは限らない。
        if (saved === undefined) throw new Error('解析の一部を取得できませんでした');
        return [id, saved];
      }),
    );
  };
  // 走査中に内容や公開範囲が変わったオブジェクトは変更しない。
  const unchanged = (file: FileMetadata) =>
    objects +
    '/' +
    encodeURIComponent(file.name) +
    '?' +
    new URLSearchParams({ ifGenerationMatch: file.generation, ifMetagenerationMatch: file.metageneration });
  const remove = (file: FileMetadata) => request(unchanged(file), { method: 'DELETE' });
  const makePrivate = async (file: FileMetadata) => {
    // 保存済みの値を書くと、照合後に設定が変わった場合に公開を広げてしまう。
    const body = JSON.stringify({ metadata: { visibilityLevel: 'private' } });
    const response = await request(unchanged(file), { method: 'PATCH', body });
    // 応答を読み切らないと、変更した件数だけ接続が残る。
    await response.arrayBuffer();
  };
  return { firestore, documents, bucket, objects, request, pages, readAnalyses, remove, makePrivate };
};
