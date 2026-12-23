import { execFile, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { expect, onTestFinished, test } from 'vitest';

import { findLoosening, isApproved, looseningOf } from './guardrails.mjs';

const lint = (rules, ...overrides) => JSON.stringify({ rules, overrides });
const quality = (...steps) => `jobs:\n  quality:\n    steps:\n${steps.map((step) => `      - ${step}\n`).join('')}`;
const coverage = (value) => `export default {\n  coverage: {\n    thresholds: { 100: ${value} },\n  },\n};\n`;

test.each([
  ['例外コメントを足す', 'src/a.ts', '', '// oxlint-disable-next-line a -- 理由', ['+ oxlint-disable-next-line a']],
  [
    '例外の規則を増やす',
    'a.css',
    '/* stylelint-disable a */',
    '/* stylelint-disable a, b */',
    ['+ stylelint-disable b'],
  ],
  ['型エラーを無視する', 'src/a.ts', '', '// @ts-expect-error 理由', ['+ @ts-expect-error']],
  ['カバレッジの計測から外す', 'src/a.ts', '', '/* v8 ignore next -- @preserve 理由 */', ['+ v8 ignore']],
  ['未使用の検出から外す', 'src/a.ts', '', '/** @public */', ['+ @public']],
  ['テストを消す', 'src/a.test.ts', "test('a', f);\ntest.each([1])('b', f);", "test('a', f);", ['- テスト']],
  ['テストを飛ばす', 'src/a.test.ts', "test('a', f);", "test.skip('a', f);", ['- テスト', '+ テストの .skip']],
  ['条件が合うとE2Eを飛ばす', 'e2e/a.e2e.ts', '', 'test.fixme(isMobile);', ['+ テストの .fixme']],
  ['失敗したテストをやり直す', 'src/a.test.ts', "test('a', f);", "test('a', { retry: 2 }, f);", ['+ テストの retry']],
  ['Lintの規則を消す', '.oxlintrc.json', lint({ a: 'error' }), lint({}), ['- .oxlintrc.json: rules → a → error']],
  [
    'Lintの規則を無効にする',
    '.oxlintrc.json',
    lint({ a: 'error' }),
    lint({ a: 'off' }),
    ['- .oxlintrc.json: rules → a → error', '+ .oxlintrc.json: rules → a → off'],
  ],
  [
    '一部のファイルだけLintの規則を無効にする',
    '.oxlintrc.json',
    lint({ a: 'error' }),
    lint({ a: 'error' }, { files: ['src/a.ts'], rules: { a: 'off' } }),
    ['+ .oxlintrc.json: src/a.ts → rules → a → off'],
  ],
  [
    'Lintの規則が許す値を増やす',
    '.oxlintrc.json',
    lint({ a: ['error', { allow: ['b'] }] }),
    lint({ a: ['error', { allow: ['b', 'c'] }] }),
    ['+ .oxlintrc.json: rules → a → allow → c'],
  ],
  [
    'Lintの規則の対象を狭める',
    '.oxlintrc.json',
    lint({}, { files: ['src/**'], rules: { a: 'error' } }),
    lint({}, { files: ['src/**'], excludeFiles: ['src/a.ts'], rules: { a: 'error' } }),
    ['+ .oxlintrc.json: src/** → excludeFiles → src/a.ts'],
  ],
  [
    'Lintの規則を使うフォルダーを狭める',
    '.oxlintrc.json',
    lint({}, { files: ['src/**'], rules: { a: 'error' } }),
    lint({}, { files: ['src/a/**'], rules: { a: 'error' } }),
    ['- .oxlintrc.json: src/** → rules → a → error', '+ .oxlintrc.json: src/a/** → rules → a → error'],
  ],
  [
    '型検査を緩める',
    'tsconfig.json',
    '{ "compilerOptions": { "strict": true } }',
    '{ "compilerOptions": { "strict": false }, "exclude": ["src/a.ts"] }',
    ['- tsconfig.json: strict → true', '+ tsconfig.json: strict → false', '+ tsconfig.json: exclude → src/a.ts'],
  ],
  [
    '未使用の検出の対象を狭める',
    'knip.json',
    '{ "project": ["**/*.ts"] }',
    '{ "project": ["**/*.ts", "!src/a.ts"], "entry": ["src/b.ts"] }',
    ['+ knip.json: project → !src/a.ts', '+ knip.json: entry → src/b.ts'],
  ],
  [
    '検査のコマンドを変える',
    'package.json',
    '{ "scripts": { "lint": "oxlint --deny-warnings ." } }',
    '{ "scripts": { "lint": "oxlint ." } }',
    ['- package.json: lint → oxlint --deny-warnings .', '+ package.json: lint → oxlint .'],
  ],
  [
    'カバレッジの基準を下げる',
    'vitest.config.ts',
    coverage(true),
    coverage(99),
    [
      '- vitest.config.ts: coverage: { thresholds: { 100: true }, }',
      '+ vitest.config.ts: coverage: { thresholds: { 100: 99 }, }',
    ],
  ],
  [
    'テストを実行の対象から外す',
    'vitest.projects.ts',
    "const app = { include: ['a', 'b'] };",
    "const app = { include: ['a'] };",
    ["+ vitest.projects.ts: const app = { include: ['a'] };"],
  ],
  [
    'テストの組を実行から外す',
    'vitest.unit.ts',
    '{ test: suites.a },\n{ test: suites.b },',
    '{ test: suites.a },',
    ['+ vitest.unit.ts: { test: suites.a },'],
  ],
  [
    'テストの組をカバレッジの計測から外す',
    'vitest.config.ts',
    '...suites.a,\n...suites.b,',
    '...suites.a,',
    ['- vitest.config.ts: suites.b'],
  ],
  [
    'テストを対象から外し、失敗をやり直し、処理されない例外を許す',
    'vitest.config.ts',
    'export default {\n};',
    "export default {\n  exclude: ['a'],\n  retry: 2,\n  dangerouslyIgnoreUnhandledErrors: true,\n};",
    [
      "+ vitest.config.ts: exclude: ['a'],",
      '+ vitest.config.ts: retry: 2,',
      '+ vitest.config.ts: dangerouslyIgnoreUnhandledErrors: true,',
    ],
  ],
  [
    'E2Eの対象を狭め、失敗をやり直す',
    'playwright.config.ts',
    "export default {\n  testDir: './e2e',\n};",
    "export default {\n  testDir: './e2e/a',\n  retries: 3,\n};",
    ["+ playwright.config.ts: export default { testDir: './e2e/a', retries: 3, };"],
  ],
  [
    '依存の待機期間を縮め、待たない依存を足し、インストール時の実行を許す',
    'pnpm-workspace.yaml',
    'minimumReleaseAge: 4320\nallowBuilds:\n  a: true\n',
    'minimumReleaseAge: 0\nminimumReleaseAgeExclude:\n- b@1.0.0\nallowBuilds:\n  a: true\n  b: true\n',
    [
      '- pnpm-workspace.yaml: minimumReleaseAge: 4320',
      '+ pnpm-workspace.yaml: minimumReleaseAge: 0',
      '+ pnpm-workspace.yaml: - b@',
      '+ pnpm-workspace.yaml: b: true',
    ],
  ],
  [
    'CIの手順を消す',
    '.github/workflows/ci.yml',
    quality('run: pnpm lint', 'run: pnpm knip'),
    quality('run: pnpm lint'),
    [
      '- .github/workflows/ci.yml: quality: steps: - run: pnpm lint - run: pnpm knip',
      '+ .github/workflows/ci.yml: quality: steps: - run: pnpm lint',
    ],
  ],
  [
    'アクションの参照を版からブランチに変える',
    '.github/workflows/ci.yml',
    quality('uses: a/b@v1'),
    quality('uses: a/b@main'),
    [
      '- .github/workflows/ci.yml: quality: steps: - uses: a/b',
      '+ .github/workflows/ci.yml: quality: steps: - uses: a/b@main',
    ],
  ],
  [
    'CIが省略する条件を変える',
    'scripts/ci-plan.mjs',
    'const documents = /^docs/;\n\nexport const plan = {\n  static: true,\n};\n',
    'const documents = /^src/;\n\nexport const plan = {\n  static: true,\n};\n',
    ['- scripts/ci-plan.mjs: const documents = /^docs/;', '+ scripts/ci-plan.mjs: const documents = /^src/;'],
  ],
  [
    '自作のLintの規則を緩める',
    'scripts/oxlint.mjs',
    'const a = {\n  create: (node) => report(node),\n};\n',
    'const a = {\n  create: () => {},\n};\n',
    [
      '- scripts/oxlint.mjs: const a = { create: (node) => report(node), };',
      '+ scripts/oxlint.mjs: const a = { create: () => {}, };',
    ],
  ],
  [
    '保存データの権限を変える',
    'firebase/firestore.rules',
    'allow read: if false;',
    'allow read: if true;',
    ['+ firebase/firestore.rules: allow read: if true;'],
  ],
])('%s変更を見つける', (_, file, before, after, found) => {
  expect(findLoosening(before === undefined ? {} : { [file]: before }, { [file]: after })).toEqual(found);
});

test('新しい規則と一緒に既存の規則も切る例外は、既存の規則の分だけを見つける', () => {
  expect(
    findLoosening(
      { '.oxlintrc.json': lint({ a: 'error' }) },
      {
        '.oxlintrc.json': lint({ a: 'error', b: 'error' }),
        'src/a.ts': '// oxlint-disable-next-line a, b -- 理由',
      },
    ),
  ).toEqual(['+ oxlint-disable-next-line a']);
});

test.each([
  '.eslintignore',
  'src/.oxlintrc.json',
  'src/.oxlintrc.jsonc',
  'src/oxlint.config.ts',
  'src/.stylelintrc.json',
  'stylelint.config.js',
  'playwright.config.mts',
])('検査の設定を別のファイル %s に置く変更を見つける', (file) => {
  expect(findLoosening({}, { [file]: '{}' })).toEqual([`+ ${file}: {}`]);
});

test.each([
  [
    '規則を足し、その規則だけの例外を付ける',
    { '.oxlintrc.json': lint({ a: 'error' }) },
    {
      '.oxlintrc.json': lint(
        { a: 'error', b: ['error', { allow: ['c'] }] },
        { files: ['e2e/**'], rules: { b: 'off' } },
      ),
      'src/a.ts': '// oxlint-disable-next-line b -- 理由',
    },
  ],
  [
    '例外をなくす',
    { '.oxlintrc.json': lint({ a: ['error', { allow: ['b'] }] }), 'src/a.ts': '// @ts-expect-error 理由' },
    { '.oxlintrc.json': lint({ a: 'error' }), 'src/a.ts': '' },
  ],
  [
    'テストと例外コメントを別のファイルへ移し、テストを足す',
    { 'src/a.test.ts': "// oxlint-disable-next-line a -- 理由\ntest('a', f);" },
    { 'src/b.test.ts': "// oxlint-disable-next-line a -- 別の理由\ntest('a', f);\nit('b', f);" },
  ],
  [
    'CIにジョブを足し、コメントを変える',
    { '.github/workflows/ci.yml': quality('run: pnpm lint') },
    {
      '.github/workflows/ci.yml': `# 説明\n${quality('run: pnpm lint')}\n  e2e:\n    steps:\n      - run: pnpm test:e2e\n`,
    },
  ],
  [
    '自作のLintの規則を足し、既存の規則は改行とメッセージだけを変える',
    { 'scripts/oxlint.mjs': "const a = (node) => report(node, 'だめです');\n\nexport default { rules: { a } };\n" },
    {
      'scripts/oxlint.mjs':
        "const a = (node) =>\n  report(node, '直し方です');\n\nconst b = () => {};\n\nexport default { rules: { a, b } };\n",
    },
  ],
  [
    'カバレッジの検査と依存の待機期間を新しく設ける',
    { 'vitest.config.ts': 'export default {\n};\n', 'pnpm-workspace.yaml': '' },
    { 'vitest.config.ts': coverage(true), 'pnpm-workspace.yaml': 'minimumReleaseAge: 4320\n' },
  ],
  [
    '検査に関わらない設定を変える',
    {
      'tsconfig.json': '{ "compilerOptions": { "target": "ES2017" } }',
      'package.json': '{ "scripts": { "dev": "a" } }',
    },
    { 'tsconfig.json': '{ "compilerOptions": { "target": "ES2022" } }', 'package.json': '{ "scripts": {} }' },
  ],
])('%s変更は見つけない', (_, before, after) => {
  expect(findLoosening(before, after)).toEqual([]);
});

const readFiles = (...files) => Object.fromEntries(files.map((file) => [file, readFileSync(file, 'utf8')]));

test('Renovateが版を更新し、修正版を待機期間の例外に加え、後で外す変更は見つけない', () => {
  const before = readFiles(
    '.github/actions/setup/action.yaml',
    '.github/workflows/ci.yml',
    'package.json',
    'pnpm-workspace.yaml',
  );
  const after = Object.fromEntries(
    Object.entries(before).map(([file, text]) => [
      file,
      text
        .replace(/(uses: [^@\s]+)@v\d+/g, '$1@0123456789abcdef0123456789abcdef01234567 # v99.0.0')
        .replace(/\d+\.\d+\.\d+/g, '99.0.0'),
    ]),
  );
  after['pnpm-workspace.yaml'] +=
    '\nminimumReleaseAgeExclude:\n  # Renovate security update: stripe@99.0.1\n  - stripe@99.0.1\n';
  for (const [file, text] of Object.entries(after)) expect(text).not.toBe(before[file]);
  expect(findLoosening(before, after)).toEqual([]);
  expect(findLoosening(after, before)).toEqual([]);
});

test.each([
  ['.github/actions/setup/action.yaml', ['+ ']],
  ['.github/workflows/ci.yml', ['- quality: ', '- e2e: ']],
  ['.oxlintrc.json', ['- rules → no-empty → error', '+ src/**/*.{ts,tsx} → excludeFiles → src/test/**']],
  ['.stylelintrc.js', ['+ ']],
  ['firebase/firestore.rules', ['+ ']],
  ['firebase/storage.rules', ['+ ']],
  ['knip.json', ['- project → ', '+ entry → ']],
  ['package.json', ['- lint → ', '- test:e2e → ']],
  ['playwright.config.ts', ['+ ']],
  ['playwright.stripe.config.ts', ['+ ']],
  ['pnpm-workspace.yaml', ['- minimumReleaseAge: ', '+ esbuild: true']],
  ['scripts/ci-plan.mjs', ['- const documents = ', '- export const planForFiles = ']],
  ['scripts/guardrails.mjs', ['- const mustStay = ', '- export const findLoosening = ']],
  ['scripts/oxlint.mjs', ['- const noEffect = ', '- const features = ']],
  ['tsconfig.json', ['- strict → true', '+ exclude → ']],
  ['vitest.config.ts', ['- coverage: ', '- suites.browser', '+ exclude: ']],
  ['vitest.projects.ts', ['+ ']],
  ['vitest.unit.ts', ['+ ']],
])('実際の %s から、検査と例外を読み取れる', (file, items) => {
  const files = readFiles(file);
  const found = [...findLoosening(files, {}), ...findLoosening({}, files)];
  for (const item of items) {
    const [sign, name] = [item.slice(0, 2), item.slice(2)];
    expect(found).toContainEqual(expect.stringContaining(`${sign}${file}: ${name}`));
  }
});

const runName = (base, number = 1) => `PRの題名 (#${number} ${base})`;
const ignore = (...rules) => rules.map((name) => `// oxlint-disable-next-line ${name} -- 理由\n`).join('');
const strict = (value) => ({ 'tsconfig.json': JSON.stringify({ compilerOptions: { strict: value } }) });

const startGitHub = async (runs) => {
  const app = new Hono().basePath('/repos/owner/app/actions');
  app.get('/workflows/guardrails.yml/runs', (c) => {
    if (!runs) return c.json({}, 502);
    const { event, status, branch } = c.req.query();
    const matched = runs.filter((run) => run.branch === branch);
    const listed = event === 'pull_request_target' && status === 'success' ? matched : [];
    return c.json({
      workflow_runs: listed.map(({ number, base, head }) => ({
        id: head,
        display_title: runName(base, number),
        head_sha: head,
      })),
    });
  });
  app.get('/runs/:id/approvals', (c) => {
    const { state } = runs.find(({ head }) => head === c.req.param('id'));
    return c.json(state ? [{ state }] : []);
  });
  const server = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1' });
  await once(server, 'listening');
  onTestFinished(() => new Promise((resolve) => server.close(resolve)));
  Object.assign(process.env, {
    GITHUB_API_URL: `http://127.0.0.1:${server.address().port}`,
    GITHUB_REPOSITORY: 'owner/app',
  });
};

const temporaryDirectory = () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'guardrails-'));
  onTestFinished(() => rmSync(directory, { recursive: true }));
  return directory;
};

// コミットごとに git を起動すると、負荷の高いCIで1件に数秒かかる。
const createCommits = (commits) => {
  const [origin, clone] = [temporaryDirectory(), temporaryDirectory()];
  const git = (directory, args, input) =>
    execFileSync('git', ['--git-dir', directory, ...args], { encoding: 'utf8', input }).trim();
  for (const directory of [origin, clone]) git(directory, ['init', '--bare', '--quiet']);
  git(clone, ['remote', 'add', 'origin', origin]);
  const history = Object.entries(commits).flatMap(([name, [parents, files]]) => [
    `commit refs/heads/${name}`,
    'committer test <test@example.com> 0 +0000',
    'data 0',
    ...parents.map((parent, index) => `${index === 0 ? 'from' : 'merge'} refs/heads/${parent}`),
    ...Object.entries(files).flatMap(([file, text]) => [
      `M 100644 inline ${file}`,
      `data ${Buffer.byteLength(text)}`,
      text,
    ]),
  ]);
  git(origin, ['fast-import', '--quiet'], history.join('\n'));
  process.env.GIT_DIR = clone;
  const names = Object.keys(commits);
  const hashes = git(origin, ['rev-parse', ...names]).split('\n');
  return Object.fromEntries(names.map((name, index) => [name, hashes[index]]));
};

const isAlreadyApproved = (base, head) => isApproved(looseningOf(runName(base), head), runName(base), 'topic');

test('PRを作った後に main が強めた検査を、PRが緩めたとはみなさない', () => {
  const { main, head } = createCommits({
    start: [[], strict(false)],
    head: [['start'], { 'a.ts': 'a();' }],
    main: [['start'], strict(true)],
  });
  expect(looseningOf(runName(main), head)).toEqual([]);
});

test.each([
  ['例外を増やす', 'a.ts', '', ignore('a'), ignore('a', 'a')],
  ['同じ検査をさらに緩める', 'vitest.config.ts', coverage(true), coverage(99), coverage(50)],
])('承認した内容は、main を取り込んでも求め直さず、%sと求め直す', async (_, file, original, loose, looser) => {
  const { start, approved, main, merged, changed } = createCommits({
    start: [[], { [file]: original }],
    approved: [['start'], { [file]: loose }],
    main: [['start'], strict(true)],
    merged: [['approved', 'main'], strict(true)],
    changed: [['merged'], { [file]: looser }],
  });
  await startGitHub([{ branch: 'topic', base: start, head: approved, state: 'approved' }]);
  expect(await isAlreadyApproved(main, merged)).toBe(true);
  expect(await isAlreadyApproved(main, changed)).toBe(false);
});

test('積んだPRへの承認は、付け替えて加わった下の層の変更には及ばない', async () => {
  const { main, lower, head } = createCommits({
    main: [[], {}],
    lower: [['main'], { 'a.ts': ignore('a') }],
    head: [['lower'], { 'b.ts': ignore('b') }],
  });
  await startGitHub([{ branch: 'topic', base: lower, head, state: 'approved' }]);
  expect(await isAlreadyApproved(lower, head)).toBe(true);
  expect(await isAlreadyApproved(main, head)).toBe(false);
});

test.each([
  ['承認していない', {}],
  ['却下した', { state: 'rejected' }],
  ['同じブランチの別のPRで承認した', { number: 2, state: 'approved' }],
])('%s内容は、承認を待つ', async (_, run) => {
  const { main, head } = createCommits({ main: [[], {}], head: [['main'], { 'a.ts': ignore('a') }] });
  await startGitHub([{ branch: 'topic', base: main, head, ...run }]);
  expect(await isAlreadyApproved(main, head)).toBe(false);
});

const command = () => {
  const directory = temporaryDirectory();
  const [output, summary] = ['output', 'summary'].map((name) => path.join(directory, name));
  const run = (base, head) =>
    promisify(execFile)(process.execPath, ['scripts/guardrails.mjs'], {
      env: {
        ...process.env,
        RUN_NAME: runName(base),
        HEAD: head,
        BRANCH: 'topic',
        GITHUB_OUTPUT: output,
        GITHUB_STEP_SUMMARY: summary,
      },
    });
  return { output, summary, run };
};

test('検査を緩めるPRだけが、緩めた内容を示して承認を待つ', async () => {
  const { main, unchanged, loose } = createCommits({
    main: [[], strict(true)],
    unchanged: [['main'], { 'a.ts': 'a();' }],
    loose: [['main'], strict(false)],
  });
  await startGitHub([]);
  const { output, summary, run } = command();
  await run(main, unchanged);
  expect(readFileSync(output, 'utf8')).toBe('loosened=false\n');
  await run(main, loose);
  expect(readFileSync(output, 'utf8')).toBe('loosened=false\nloosened=true\n');
  expect(readFileSync(summary, 'utf8')).toContain('- tsconfig.json: strict → true\n+ tsconfig.json: strict → false\n');
});

test('承認の記録をGitHubから取得できないときは、承認済みとみなさず失敗する', async () => {
  const { main, loose } = createCommits({ main: [[], strict(true)], loose: [['main'], strict(false)] });
  await startGitHub(null);
  const { output, run } = command();
  await expect(run(main, loose)).rejects.toThrow('GitHub API が失敗しました');
  expect(existsSync(output)).toBe(false);
});
