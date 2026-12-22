import { FIREBASE_COLLECTIONS } from '../src/shared/lib/firebase/collections';
import { analysisFilePrefixes, storagePaths } from '../src/shared/lib/firebase/storage/paths';
import {
  type FileMetadata,
  isAnalysisId,
  openAnalysisFiles,
  type Options,
  parseArguments,
} from './analysis-file-store';

type Analysis = { fields?: { ownerUid?: { stringValue: string }; visibilityLevel?: { stringValue: string } } };

export async function* migrateAnalysisImages({ target, apply }: Options, pageSize = 100) {
  const { firestore, documents, bucket, objects, request, pages, remove } = openAnalysisFiles(target);
  const prefix = analysisFilePrefixes.ogImages;
  const analyses = `${firestore}/v1/${documents}/${FIREBASE_COLLECTIONS.analyses}`;
  const read = async <T>(url: string) => {
    const response = await request(url, {}, true);
    if (response.ok) return (await response.json()) as T;
    await response.body?.cancel();
    return undefined;
  };

  const migrate = async (file: FileMetadata, id: string) => {
    const doc = await read<Analysis>(`${analyses}/${id}?mask.fieldPaths=ownerUid&mask.fieldPaths=visibilityLevel`);
    if (!doc) return '解析なし';
    const ownerUid = doc.fields?.ownerUid?.stringValue;
    if (!ownerUid || ownerUid.includes('/') || file.metadata?.ownerUid !== ownerUid) return '所有者不一致';
    const visibilityLevel = doc.fields?.visibilityLevel?.stringValue;
    if (
      !visibilityLevel ||
      !['public', 'unlisted', 'private'].includes(visibilityLevel) ||
      file.metadata.visibilityLevel !== visibilityLevel
    )
      return '公開範囲不一致';
    if (
      file.contentType !== 'image/png' ||
      !file.md5Hash ||
      !file.generation ||
      !file.metageneration ||
      !(Number(file.size) > 0 && Number(file.size) < 1024 * 1024)
    )
      return '画像形式不正';

    const destination = storagePaths.getAnalysisOgImagePath(ownerUid, id);
    const encoded = encodeURIComponent(destination);
    const matches = (copy: FileMetadata) =>
      copy.name === destination &&
      copy.size === file.size &&
      copy.md5Hash === file.md5Hash &&
      copy.contentType === file.contentType &&
      copy.metadata?.visibilityLevel === visibilityLevel;
    const existing = await read<FileMetadata>(objects + '/' + encoded);
    if (existing && !matches(existing)) return '移行先不一致';
    if (!apply) return existing ? '旧画像の削除候補' : '移行候補';

    if (!existing) {
      // 一覧の取得後に更新された画像や、新しい画面が先に保存した画像を上書きしない。
      const conditions = new URLSearchParams({
        ifGenerationMatch: '0',
        ifSourceGenerationMatch: file.generation,
        ifSourceMetagenerationMatch: file.metageneration,
      });
      const url = `${objects}/${encodeURIComponent(file.name)}/copyTo/b/${bucket}/o/${encoded}?${conditions}`;
      const response = await request(url, {
        method: 'POST',
        // Cloud Storage はコピー先のメタデータを指定すると、元の Content-Type を引き継がない。
        body: JSON.stringify({
          contentType: file.contentType,
          cacheControl: 'private, no-store',
          metadata: { visibilityLevel },
        }),
      });
      if (!matches(await response.json())) throw new Error(`コピー後の画像を照合できませんでした (${file.name})`);
    }
    // コピー直後に中断した場合も、内容と公開範囲が一致したときだけ旧画像の削除から再開する。
    await remove(file);
    return '移行済み';
  };

  for await (const files of pages(prefix, pageSize)) {
    for (const file of files) {
      const id = file.name.slice(prefix.length);
      if (!isAnalysisId(id)) continue;
      yield { path: file.name, status: await migrate(file, id) };
    }
  }
}

if (import.meta.main) {
  const options = parseArguments(process.argv.slice(2));
  const counts = new Map<string, number>();
  for await (const { path, status } of migrateAnalysisImages(options)) {
    console.log(status, path);
    counts.set(status, (counts.get(status) ?? 0) + 1);
    if (status !== '移行済み' && status !== '移行候補' && status !== '旧画像の削除候補') process.exitCode = 1;
  }
  console.log(options.target, options.apply ? '移行結果' : '事前確認', Object.fromEntries(counts));
}
