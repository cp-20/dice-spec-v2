import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Storage Emulator はポートやプロジェクトが違っても同じ一時ディレクトリを終了時に削除する。
// CLI の起動ごとに隔離し、他のテストがアップロード中のファイルを巻き込まない。
const directory = mkdtempSync(join(tmpdir(), 'dice-spec-firebase-'));
process.env.TMPDIR = directory;
process.env.TEMP = directory;
process.env.TMP = directory;
process.on('exit', () => rmSync(directory, { recursive: true, force: true }));
await import('firebase-tools/lib/bin/firebase.js');
