import { readFileSync } from 'node:fs';

import { GoogleAuth } from 'google-auth-library';

import development from '../firebase/firebase-dev.json' with { type: 'json' };
import integration from '../firebase/firebase-integration.json' with { type: 'json' };
import production from '../firebase/firebase.json' with { type: 'json' };
import { integrationProjectId } from '../src/test/firebaseConfig';

export type Options = { target: 'dev' | 'prod' | 'emulator'; apply: boolean };
export type FileMetadata = {
  name: string;
  updated: string;
  generation: string;
  metageneration: string;
  size: string;
  contentType: string;
  md5Hash?: string;
  metadata?: { ownerUid?: string; visibilityLevel?: string };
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
          'items(name,generation,metageneration,updated,size,contentType,md5Hash,metadata/ownerUid,metadata/visibilityLevel),nextPageToken',
      });
      if (pageToken) query.set('pageToken', pageToken);
      const page: { items?: FileMetadata[]; nextPageToken?: string } = await (
        await request(objects + '?' + query)
      ).json();
      pageToken = page.nextPageToken;
      yield page.items ?? [];
    } while (pageToken);
  }
  const remove = async (file: FileMetadata) => {
    // 走査中に内容や公開範囲が変わったオブジェクトは削除しない。
    const conditions = new URLSearchParams({
      ifGenerationMatch: file.generation,
      ifMetagenerationMatch: file.metageneration,
    });
    await request(objects + '/' + encodeURIComponent(file.name) + '?' + conditions, { method: 'DELETE' });
  };
  return { firestore, documents, bucket, objects, request, pages, remove };
};
