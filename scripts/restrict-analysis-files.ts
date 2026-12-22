import { analysisFilePrefixes, storagePaths } from '../src/shared/lib/firebase/storage/paths';
import {
  type FileMetadata,
  isAnalysisId,
  openAnalysisFiles,
  type Options,
  parseArguments,
  type SavedSettings,
} from './analysis-file-store';

const isShared = ({ visibilityLevel }: SavedSettings) => visibilityLevel === 'public' || visibilityLevel === 'unlisted';

const targets = [
  {
    kind: '原文',
    prefix: analysisFilePrefixes.records,
    getPath: storagePaths.getAnalysisRecordsPath,
    isReadable: (settings: SavedSettings) => isShared(settings) && settings.showRecordDetails === true,
  },
  {
    kind: '共有画像',
    prefix: analysisFilePrefixes.ogImages,
    getPath: storagePaths.getAnalysisOgImagePath,
    isReadable: isShared,
  },
];

export async function* restrictAnalysisFiles({ target, apply }: Options, pageSize = 100) {
  const { pages, readAnalyses, makePrivate } = openAnalysisFiles(target);
  for (const { kind, prefix, getPath, isReadable } of targets) {
    const compare = ({ name, metadata }: FileMetadata, id: string, saved: SavedSettings | null | undefined) => {
      if (!saved?.ownerUid || name !== getPath(saved.ownerUid, id)) return '対象外';
      const readable = isReadable({ ...metadata, showRecordDetails: metadata?.showRecordDetails === 'true' });
      if (readable === isReadable(saved)) return '一致';
      return readable ? '設定より広い' : '設定より狭い';
    };
    for await (const page of pages(prefix, pageSize)) {
      const files = page
        .map((file) => ({ file, id: file.name.slice(file.name.lastIndexOf('/') + 1) }))
        .filter(({ id }) => isAnalysisId(id));
      if (files.length === 0) continue;
      const analyses = await readAnalyses(files.map(({ id }) => id));
      for (const { file, id } of files) {
        let status = compare(file, id, analyses.get(id));
        if (apply && status === '設定より広い') status = compare(file, id, (await readAnalyses([id])).get(id));
        const restrict = apply && status === '設定より広い';
        if (restrict) await makePrivate(file);
        yield { kind, id, status: restrict ? '非公開に変更済み' : status };
      }
    }
  }
}

if (import.meta.main) {
  const options = parseArguments(process.argv.slice(2));
  const counts = new Map<string, number>();
  for await (const { kind, id, status } of restrictAnalysisFiles(options)) {
    if (status === '設定より広い' || status === '非公開に変更済み') console.log(status, kind, id);
    const key = kind + ' ' + status;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  console.log(options.target, options.apply ? '変更結果' : '点検結果', Object.fromEntries(counts));
}
