import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { expect, test } from 'vitest';

test('実際のLint設定で状態の二重管理、サーバー境界の逸脱、根拠のない除外、意図しない動きを検出する', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'dice-lint-'));
  try {
    mkdirSync(join(cwd, 'scripts'));
    for (const path of ['.oxlintrc.json', 'scripts/oxlint.mjs']) copyFileSync(path, join(cwd, path));
    const file = (name, source) => {
      const path = join(cwd, 'src/app', name);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, source);
    };
    file('page.tsx', "'use client'; export default function Page() { return null; }");
    file(
      'form.tsx',
      `
      import { useEffect as sync, useState } from 'react';
      export function Form({ title }) {
        const [copy] = useState({ title });
        sync(() => { document.title = title; }, [title]);
        return <p>{copy.title}</p>;
      }
    `,
    );
    file(
      'panel.tsx',
      `
      'use client';
      import * as R from 'react';
      import { serverEnv } from '@/features/stripe/server/env';
      export function Panel() {
        // oxlint-disable-next-line dice/no-effect
        R.useLayoutEffect(() => { document.title = serverEnv('APP_ORIGIN'); }, []);
        return null;
      }
    `,
    );
    file('legacy.ts', "import { useRouter } from 'next/router'; export { useRouter };");
    file(
      'lazy.tsx',
      `
      import React from 'react';
      export function Name({ user }) {
        const [name] = React.useState(() => user.name);
        return <p>{name}</p>;
      }
    `,
    );
    file('server.ts', "'use client'; import { read } from '@/features/account/server/read'; export { read };");
    file('account.ts', "import { signOut as exit } from 'firebase/auth'; export { exit };");
    file('excluded.ts', '/* v8 ignore file */\nexport const value = 1;');
    for (const name of ['saved.ts', 'saved.test.ts']) {
      file(
        name,
        "import { getDocFromServer as load } from 'firebase/firestore'; export const read = (ref) => load(ref);",
      );
    }
    file('broad.tsx', 'export const card = <div className="p-4 hover:transition-all" />;');
    file('motion.ts', "export const tab = 'motion-safe:before:transition-transform before:duration-200';");
    file('color.ts', "export const item = 'transition-colors duration-100 motion-safe:before:transition-transform';");
    file(
      'ok.tsx',
      `
      'use client';
      import { useEffect, useState } from 'react';
      export function Editor({ title }) {
        const [draft, setDraft] = useState(null);
        const [options] = useState(() => {
          const size = 10;
          return { size };
        });
        const value = draft ?? title;
        // oxlint-disable-next-line dice/no-effect -- タブのタイトルに編集中の名前を反映する。
        useEffect(() => { document.title = value; }, [value]);
        return <input size={options.size} value={value} onChange={event => setDraft(event.target.value)} />;
      }
    `,
    );
    const result = spawnSync(resolve('node_modules/.bin/oxlint'), ['--format', 'json', 'src'], {
      cwd,
      encoding: 'utf8',
    });
    expect(result.status, result.stderr).toBe(1);
    const errors = JSON.parse(result.stdout).diagnostics.map(({ filename, code }) => [
      filename.split('/').at(-1),
      code,
    ]);
    expect(errors.sort()).toEqual([
      ['account.ts', 'dice(guard-sign-out)'],
      ['broad.tsx', 'dice(explicit-transition)'],
      ['excluded.ts', 'dice(explain-ignore)'],
      ['form.tsx', 'dice(no-effect)'],
      ['form.tsx', 'dice(no-state-copy)'],
      ['lazy.tsx', 'dice(no-state-copy)'],
      ['legacy.ts', 'dice(app-router)'],
      ['motion.ts', 'dice(explicit-transition)'],
      ['page.tsx', 'dice(app-router)'],
      ['panel.tsx', 'dice(app-router)'],
      ['panel.tsx', 'dice(explain-ignore)'],
      ['saved.test.ts', 'dice(read-saved)'],
      ['saved.ts', 'dice(read-saved)'],
      ['server.ts', 'dice(app-router)'],
    ]);
  } finally {
    rmSync(cwd, { recursive: true });
  }
});
