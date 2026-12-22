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
  const { pages, readAnalyses, remove } = openAnalysisFiles(target);
  for (const prefix of Object.values(analysisFilePrefixes)) {
    for await (const page of pages(prefix, pageSize)) {
      const files = page.flatMap((file) => {
        const id = getAnalysisId(file.name);
        if (!id || !(Date.parse(file.updated) <= now - minAge) || !file.generation || !file.metageneration) return [];
        return [{ file, id }];
      });
      if (files.length === 0) continue;
      const analyses = await readAnalyses(files.map(({ id }) => id));
      for (const { file, id } of files) {
        if (analyses.get(id) !== null) continue;
        if (apply) {
          // 同じページの他のファイルを処理している間に、本体だけ復旧する場合がある。
          if ((await readAnalyses([id])).get(id) !== null) continue;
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
