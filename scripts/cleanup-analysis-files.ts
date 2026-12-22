import { FIREBASE_COLLECTIONS } from '../src/shared/lib/firebase/collections';
import { analysisFilePrefixes, storagePaths } from '../src/shared/lib/firebase/storage/paths';
import { isAnalysisId, openAnalysisFiles, type Options, parseArguments } from './analysis-file-store';

const minAge = 24 * 60 * 60 * 1000;

// 保存時と同じパスを再現できるファイルだけを点検する。
const getAnalysisId = (path: string) => {
  const id = path.slice(path.lastIndexOf('/') + 1);
  if (!isAnalysisId(id)) return undefined;
  if (path === analysisFilePrefixes.ogImages + id) return id;
  const ownerUid = path.split('/')[1];
  if (
    ownerUid &&
    (path === storagePaths.getAnalysisRecordsPath(ownerUid, id) ||
      path === storagePaths.getAnalysisOgImagePath(ownerUid, id))
  )
    return id;
  return undefined;
};

export async function* cleanupAnalysisFiles({ target, apply }: Options, now = Date.now(), pageSize = 100) {
  const { firestore, documents, request, pages, remove } = openAnalysisFiles(target);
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
    for await (const page of pages(prefix, pageSize)) {
      const files = page.flatMap((file) => {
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
          await remove(file);
        }
        yield file.name;
      }
    }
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
