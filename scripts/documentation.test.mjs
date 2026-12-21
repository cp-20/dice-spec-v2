import { existsSync, globSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import { fromMarkdown } from 'mdast-util-from-markdown';
import { visit } from 'unist-util-visit';
import { expect, test } from 'vitest';

import pkg from '../package.json' with { type: 'json' };

test('開発ガイドから参照するファイルと検証コマンドが存在する', () => {
  const missing = [];
  for (const file of globSync(['README.md', 'AGENTS.md', 'docs/**/*.md', '.agents/skills/*/SKILL.md'])) {
    const tree = fromMarkdown(readFileSync(file, 'utf8'));
    visit(tree, ['link', 'image', 'definition'], ({ url }) => {
      const target = new URL(url, pathToFileURL(file));
      if (target.protocol === 'file:' && !existsSync(target)) missing.push(`${file} → ${url}`);
    });
    visit(tree, ['code', 'inlineCode'], ({ value }) => {
      for (const [, command] of value.matchAll(/\bpnpm ((?:test|bench|explore|maintenance)(?::[\w-]+)*)(?=\s|$)/g)) {
        if (!Object.hasOwn(pkg.scripts, command)) missing.push(`${file} → pnpm ${command}`);
      }
    });
  }
  expect(missing).toEqual([]);
});
