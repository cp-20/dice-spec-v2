import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { expect, onTestFinished, test } from 'vitest';

const lint = (files) => {
  const cwd = mkdtempSync(join(tmpdir(), 'dice-lint-'));
  onTestFinished(() => rmSync(cwd, { recursive: true }));
  mkdirSync(join(cwd, 'scripts'));
  for (const path of ['.oxlintrc.json', 'scripts/oxlint.mjs']) copyFileSync(path, join(cwd, path));
  for (const [name, source] of files) {
    const path = join(cwd, 'src', name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, source);
  }
  const result = spawnSync(resolve('node_modules/.bin/oxlint'), ['--format', 'json', 'src'], { cwd, encoding: 'utf8' });
  expect(result.status, result.stderr).toBe(1);
  return JSON.parse(result.stdout).diagnostics.map(({ filename, code, message }) => ({
    file: filename.slice('src/'.length),
    code,
    message,
  }));
};

test('実際のLint設定で状態の二重管理、ルートのクライアント化、根拠のない除外、意図しない動きを検出する', () => {
  const read = "import { getDocFromServer as load } from 'firebase/firestore'; export const read = (ref) => load(ref);";
  const errors = lint([
    ['app/page.tsx', "'use client'; export default function Page() { return null; }"],
    [
      'shared/form.tsx',
      `
      import { useEffect as sync, useState } from 'react';
      export function Form({ title }) {
        const [copy] = useState({ title });
        sync(() => { document.title = title; }, [title]);
        return <p>{copy.title}</p>;
      }
    `,
    ],
    [
      'shared/panel.tsx',
      `
      'use client';
      import * as R from 'react';
      import { headers } from 'next/headers';
      export function Panel() {
        // oxlint-disable-next-line dice/no-effect
        R.useLayoutEffect(() => { document.title = String(headers()); }, []);
        return null;
      }
    `,
    ],
    ['shared/legacy.ts', "import { useRouter } from 'next/router'; export { useRouter };"],
    [
      'shared/lazy.tsx',
      `
      import React from 'react';
      export function Name({ user }) {
        const [name] = React.useState(() => user.name);
        return <p>{name}</p>;
      }
    `,
    ],
    ['shared/lib/firebase/account.ts', "import { signOut as exit } from 'firebase/auth'; export { exit };"],
    ['shared/excluded.ts', '/* v8 ignore file */\nexport const value = 1;'],
    ['shared/lib/firebase/saved.ts', read],
    ['shared/lib/firebase/saved.test.ts', read],
    ['shared/broad.tsx', 'export const card = <div className="p-4 hover:transition-all" />;'],
    ['shared/motion.ts', "export const tab = 'motion-safe:before:transition-transform before:duration-200';"],
    [
      'shared/color.ts',
      "export const item = 'transition-colors duration-100 motion-safe:before:transition-transform';",
    ],
    [
      'shared/ok.tsx',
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
    ],
  ]);
  expect(errors.map(({ file, code }) => [file.split('/').at(-1), code]).sort()).toEqual([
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
  ]);
});

test('依存の向き、機能の公開面、サーバー専用のコード、SDKを使える場所を守らないファイルだけを検出する', () => {
  const direction = '依存できる向きは app → features → shared だけです';
  const order = '前にある機能だけです';
  const internal = '直下のファイルだけです';
  const server = 'サーバー専用のコードを使えるのは';
  const sdk = 'だけで使えます';
  const allowed = [
    ['features/profile/plan.ts', "import '@/features/stripe/contract';"],
    ['features/stripe/pricing.ts', "import './ui/PricingTable';"],
    ['features/stripe/api.ts', "export type { StripeAppType } from './server';"],
    ['features/stripe/server/app.ts', "import './billingStore';"],
    ['features/ccfolia/firebase/writes.ts', "import 'firebase/firestore';"],
    ['app/api/route.ts', "import '@/features/stripe/server';"],
    ['app/pricing/page.test.tsx', "import '@/features/stripe/ui/PricingTable';"],
    ['instrumentation.ts', "import '@/shared/lib/server/sentry';"],
  ];
  const forbidden = [
    ['shared/lib/alias.ts', "import '@/features/account/schema';", direction],
    ['shared/lib/relative.ts', "import '../../features/account/schema';", direction],
    ['features/account/route.ts', "export * from '@/app/layout';", direction],
    ['features/account/plan.ts', "export type { Plan } from '@/features/stripe/contract';", order],
    ['features/newcomer/model.ts', 'export {};', '依存の順序を決めてください'],
    ['features/profile/lazy.ts', "export const load = () => import('@/features/stripe/ui/PricingTable');", internal],
    ['app/pricing/page.tsx', "import '@/features/stripe/ui/PricingTable';", internal],
    ['app/pricing/_components/Price.tsx', 'export {};', 'ルートのファイルだけです'],
    ['features/stripe/checkout.ts', "import './server/billingStore';", server],
    ['app/error.tsx', "'use client';\nimport '@/features/stripe/server';", server],
    ['instrumentation-client.ts', "import '@/shared/lib/server/sentry';", server],
    ['features/ccfolia/ui/save.ts', "export type { Timestamp } from 'firebase/firestore';", sdk],
    ['features/dice/roll.ts', "export type Result = import('bcdice/lib/result').default;", sdk],
    ['shared/lib/billing.ts', "import 'stripe';", sdk],
    ['shared/lib/server/report.ts', "import '@sentry/nextjs';", sdk],
  ];
  const byFile = (a, b) => a.file.localeCompare(b.file);
  expect(lint([...allowed, ...forbidden]).toSorted(byFile)).toMatchObject(
    forbidden.map(([file, , message]) => ({ file, message: expect.stringContaining(message) })).toSorted(byFile),
  );
});
