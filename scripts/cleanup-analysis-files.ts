import { readFileSync } from 'node:fs';

import { GoogleAuth } from 'google-auth-library';

import development from '../firebase/firebase-dev.json' with { type: 'json' };
import integration from '../firebase/firebase-integration.json' with { type: 'json' };
import production from '../firebase/firebase.json' with { type: 'json' };
import { FIREBASE_COLLECTIONS } from '../src/shared/lib/firebase/collections';
import { analysisFilePrefixes, storagePaths } from '../src/shared/lib/firebase/storage/paths';
import { integrationProjectId } from '../src/test/firebaseConfig';

type Options = { target: 'dev' | 'prod' | 'emulator'; apply: boolean };
type FileMetadata = { name: string; updated: string; generation: string; metageneration: string };

export const parseArguments = ([target, flag, ...rest]: string[]): Options => {
  if ((target !== 'dev' && target !== 'prod') || (flag !== undefined && flag !== '--apply') || rest.length) {
    throw new Error('pnpm maintenance:analysis-files <dev|prod> [--apply]');
  }
  return { target, apply: flag === '--apply' };
};

// 誤った DB とバケットを照合すると全件が削除候補になる。接続先はデプロイ設定から一組で選ぶ。
const connection = (target: Options['target']) => {
  if (target === 'emulator') {
    const { firestore, storage } = integration.emulators;
    const project = integrationProjectId;
    return {
      project,
      database: '(default)',
      bucket: project + '.appspot.com',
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
    storage: 'https://storage.googleapis.com',
    headers: () => auth.getRequestHeaders(),
  };
};

const minAge = 24 * 60 * 60 * 1000;

// 保存時と同じパスを再現できるファイルだけを点検する。
const getAnalysisId = (path: string) => {
  const id = path.slice(path.lastIndexOf('/') + 1);
  if (!/^[A-Za-z0-9]{20}$/.test(id)) return;
  if (path === storagePaths.getAnalysisOgImagePath(id)) return id;
  const ownerUid = path.split('/')[1];
  if (ownerUid && path === storagePaths.getAnalysisRecordsPath(ownerUid, id)) return id;
};

export async function* cleanupAnalysisFiles({ target, apply }: Options, now = Date.now(), pageSize = 100) {
  const { headers, project, database, bucket, firestore, storage } = connection(target);
  const documents = `projects/${project}/databases/${database}/documents`;
  const objects = `${storage}/storage/v1/b/${bucket}/o`;
  const request = async (url: string, init: RequestInit = {}) => {
    const options = await headers();
    if (init.body) options.set('Content-Type', 'application/json');
    const response = await fetch(url, {
      ...init,
      cache: 'no-store',
      headers: options,
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error(`保存先との照合に失敗しました (HTTP ${response.status})`);
    return response;
  };
  const missingDocuments = async (names: string[]) => {
    const response = await request(`${firestore}/v1/${documents}:batchGet`, {
      method: 'POST',
      body: JSON.stringify({ documents: names, mask: { fieldPaths: ['ownerUid'] } }),
    });
    // 取得失敗や応答の欠落を「存在しない」と解釈しない。応答順もリクエスト順とは限らない。
    const results: { missing?: string }[] = await response.json();
    return new Set(results.map((result) => result.missing));
  };
  for (const prefix of Object.values(analysisFilePrefixes)) {
    let pageToken: string | undefined;
    do {
      const query = new URLSearchParams({
        prefix,
        maxResults: String(pageSize),
        fields: 'items(name,generation,metageneration,updated),nextPageToken',
      });
      if (pageToken) query.set('pageToken', pageToken);
      const page: { items?: FileMetadata[]; nextPageToken?: string } = await (
        await request(objects + '?' + query)
      ).json();
      pageToken = page.nextPageToken;
      const files = (page.items ?? []).flatMap((file) => {
        const id = getAnalysisId(file.name);
        if (!id || !(Date.parse(file.updated) <= now - minAge) || !file.generation || !file.metageneration) return [];
        return [{ file, document: `${documents}/${FIREBASE_COLLECTIONS.analyses}/${id}` }];
      });
      if (files.length === 0) continue;
      const missing = await missingDocuments(files.map(({ document }) => document));
      for (const { file, document } of files) {
        if (!missing.has(document)) continue;
        if (apply) {
          // 同じページの他のファイルを処理している間に、本体だけ復旧する場合がある。
          if (!(await missingDocuments([document])).has(document)) continue;
          // 走査中に内容や公開範囲が変わったオブジェクトは削除しない。
          const conditions = new URLSearchParams({
            ifGenerationMatch: file.generation,
            ifMetagenerationMatch: file.metageneration,
          });
          await request(objects + '/' + encodeURIComponent(file.name) + '?' + conditions, { method: 'DELETE' });
        }
        yield file.name;
      }
    } while (pageToken);
  }
}

if (import.meta.main) {
  const options = parseArguments(process.argv.slice(2));
  let count = 0;
  for await (const name of cleanupAnalysisFiles(options)) {
    console.log(options.apply ? '削除済み' : '候補', name);
    count++;
  }
  console.log(options.target, options.apply ? '削除済み' : '削除候補', count + '件');
}
