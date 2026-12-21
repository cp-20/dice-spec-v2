import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { readBuildOutput } from '@cloudflare/build-output-utils';
import { expect } from '@playwright/test';

// ハッシュ付きのファイル名を配信前の成果物から調べ、ブラウザでは対象の通信だけを遮断する。
export const clientChunk = async (pattern: RegExp) => {
  const { workers } = await readBuildOutput(process.cwd());
  const directory = join(workers.default.assetsDir!, '_next/static/chunks');
  const matches = readdirSync(directory).filter(
    (name) => name.endsWith('.js') && pattern.test(readFileSync(join(directory, name), 'utf8')),
  );
  expect(matches, `${pattern} を含むチャンク`).toHaveLength(1);
  return `/_next/static/chunks/${matches[0]}`;
};
