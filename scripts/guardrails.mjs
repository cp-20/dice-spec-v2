import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const property = (names) => new RegExp(String.raw`^( *)(?:.*[{,] )?(?:${names}): (?:.*[{[]\n[^]*?^\1[}\]]|.*$)`, 'gm');
const whole = /[^]+/g;

const mustStay = [
  [/^\.github\/workflows\//, /^ {0,2}\S.*(?:\n(?! {0,2}\S).*)*/gm],
  [/^scripts\/(?:ci-plan|guardrails|oxlint)\.mjs$/, /^(?!import |export default )[^\s)}\]].*(?:\n(?![^\s)}\]]).*)*/gm],
  // 依存を変えるたびに書き換わるため、検査に関わる項目だけを見る。
  [/^vitest\.config\.ts$/, property('coverage')],
  [/^vitest\.config\.ts$/, /\bsuites\.\w+/g],
  [/^pnpm-workspace\.yaml$/, /^minimumReleaseAge(?!Exclude).*$/gm],
];
const mustNotAppear = [
  // 強めたのか緩めたのかを機械では決められない。
  [/^\.github\/actions\/|^firebase\/\w+\.rules$/, whole],
  [/^\.eslintignore$|stylelint|oxlint\.config|(?<!^\.)oxlintrc/, whole],
  [/^(?:vitest\.(?:projects|unit)|playwright(?:\.stripe)?\.config)\.\w+$/, whole],
  [/^vitest\.config\.ts$/, property('exclude|retry|dangerouslyIgnoreUnhandledErrors')],
  [/^pnpm-workspace\.yaml$/, /^ *- .*$|^ +\S+: true$/gm],
];
const settings = {
  '.oxlintrc.json': ({ overrides = [], ...rest }) => [
    rest,
    ...overrides.flatMap(({ files, ...override }) => files.map((file) => ({ [file]: override }))),
  ],
  'knip.json': (config) => config,
  'package.json': ({ scripts }) =>
    Object.fromEntries(
      Object.entries(scripts).filter(([name]) => /^(?:lint|stylelint|typecheck|knip|format:check|test.*)$/.test(name)),
    ),
  'tsconfig.json': ({ compilerOptions, include, exclude }) => ({
    ...Object.fromEntries(Object.entries(compilerOptions).filter(([, value]) => typeof value === 'boolean')),
    include,
    exclude,
  }),
};
const code = /^(?!scripts\/(?:guardrails|oxlint)\.).+\.(?:[cm]?[jt]sx?|css)$/;
const directive =
  /(?:oxlint|eslint|stylelint)-disable(?:-next-line|-line)?(?: [\w@/-]+\b(?:, ?[\w@/-]+\b)*)?|\b(?:v8|c8|istanbul) ignore\b|@ts-(?:ignore|expect-error|nocheck)\b|@public\b/g;
const testFile = /\.(?:test|e2e)\.[cm]?[jt]sx?$/;
const testCall = /^\s*(?:test|it)(?:\.(?:each|for|concurrent))*\s*[(<`]/gm;
const skippedTest = /\.(?:skip(?:If)?|runIf|fixme|fails?)\b|\b(?:skip|fails|retry|retries)(?=: )/g;

const withoutWording = (text) =>
  text
    // 印の付いた依存を待機期間の例外に書き足すのは、Renovate のセキュリティ更新だけ。
    .replace(/^ *# Renovate security update: .*\n.*\n/gm, '')
    .replace(/^\s*(?:(?:#|\/\/).*)?\n/gm, '')
    .replace(/(['`])(?:(?!\1).)*[ぁ-んァ-ヶ一-龠](?:(?!\1).)*\1/g, "''")
    .replace(/(uses: [^@\s]+)@(?:v\d|[\da-f]{40}\b).*/g, '$1')
    .replace(/\d+\.\d+\.\d+/g, '');

const exceptions = (comment) => {
  const [name, ...rules] = comment.split(/[, ]+/);
  return rules.length > 0 ? rules.map((rule) => `+ ${name} ${rule}`) : [`+ ${name}`];
};

const leaves = (value, keys = []) =>
  value !== null && typeof value === 'object'
    ? Object.entries(value).flatMap(([key, item]) => leaves(item, Array.isArray(value) ? keys : [...keys, key]))
    : [{ keys, value }];

const readSettings = (path, text) => {
  const config = JSON.parse(text, (key, value) => (key === '$schema' || key === 'message' ? undefined : value));
  return leaves(settings[path](config)).map(({ keys, value }) => {
    const loose =
      keys.some((key) => /^(?:allow|assert|entry|exclude|ignore|skip)/.test(key)) ||
      /^(?:off|warn|!.*|false|null|\d+)$/.test(value) ||
      (value === true && keys.includes('rules'));
    return `${loose ? '+' : '-'} ${path}: ${[...keys, value].join(' → ')}`;
  });
};

const survey = ([path, text]) => {
  const plain = withoutWording(text);
  const parts = (table) =>
    table
      .filter(([file]) => file.test(path))
      .flatMap(([, part]) => plain.match(part) ?? [])
      .map((part) => `${path}: ${part.trim().replace(/\s+/g, ' ')}`);
  const matches = (file, pattern) => (file.test(path) && text.match(pattern)) || [];
  return [
    ...parts(mustStay).map((part) => `- ${part}`),
    ...parts(mustNotAppear).map((part) => `+ ${part}`),
    ...(Object.hasOwn(settings, path) ? readSettings(path, plain) : []),
    ...matches(testFile, testCall).map(() => '- テスト'),
    ...matches(testFile, skippedTest).map((part) => `+ テストの ${part}`),
    ...matches(code, directive).flatMap(exceptions),
  ];
};

const without = (list, other) => {
  const rest = [...other];
  return list.filter((item) => {
    const index = rest.indexOf(item);
    if (index >= 0) rest.splice(index, 1);
    return index < 0;
  });
};

const fileOf = (item) => item.slice(2).split(': ')[0];
const enabledRule = (item) => /^- \.oxlintrc\.json: .*\brules → (\S+) → error$/.exec(item)?.[1];

export const findLoosening = (before, after) => {
  const [from, to] = [before, after].map((files) => Object.entries(files).flatMap(survey));
  const removed = without(from, to).filter((item) => item.startsWith('-'));
  // 消えた検査だけを返すと、承認した後に同じ検査をさらに緩めても区別できない。
  const changedFiles = new Set(removed.map(fileOf));
  const enabled = new Set(from.map(enabledRule));
  const newRules = to.map(enabledRule).filter((rule) => !enabled.has(rule));
  const added = without(to, from).filter(
    (item) =>
      changedFiles.has(fileOf(item)) ||
      (item.startsWith('+') && !item.split(' ').some((word) => newRules.includes(word))),
  );
  return [...removed, ...added.map((item) => `+${item.slice(1)}`)];
};

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1e9 });

const parseRunName = (runName) => / \(#(?<number>\d+) (?<target>\w+)\)$/.exec(runName).groups;

export const looseningOf = (runName, head) => {
  const { target } = parseRunName(runName);
  git('fetch', '--quiet', 'origin', target, head);
  const base = git('merge-base', target, head).trim();
  const read = (commit, filter) =>
    Object.fromEntries(
      git('diff', '--name-only', '--no-renames', '-z', `--diff-filter=${filter}`, base, head)
        .split('\0')
        .filter(Boolean)
        .map((path) => [path, git('show', `${commit}:${path}`)]),
    );
  return findLoosening(read(base, 'a'), read(head, 'd'));
};

const api = async (path) => {
  const { GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_TOKEN } = process.env;
  const response = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/actions/${path}`, {
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${GITHUB_TOKEN}` },
  });
  if (!response.ok) throw new Error(`GitHub API が失敗しました: ${path} (${response.status})`);
  return response.json();
};

// main が進むたびにPRの更新が要るため、毎回求め直すと承認が終わらない。
export const isApproved = async (found, currentName, branch) => {
  const query = new URLSearchParams({ event: 'pull_request_target', status: 'success', branch });
  const { workflow_runs: runs } = await api(`workflows/guardrails.yml/runs?${query}`);
  for (const { id, display_title: runName, head_sha: head } of runs) {
    if (parseRunName(runName).number !== parseRunName(currentName).number) continue;
    const approvals = await api(`runs/${id}/approvals`);
    if (!approvals.some(({ state }) => state === 'approved')) continue;
    if (without(found, looseningOf(runName, head)).length === 0) return true;
  }
  return false;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { RUN_NAME, HEAD, BRANCH, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY } = process.env;
  const report = (...lines) => {
    const text = lines.map((line) => `${line}\n`).join('');
    process.stdout.write(text);
    appendFileSync(GITHUB_STEP_SUMMARY, text);
  };
  const found = looseningOf(RUN_NAME, HEAD);
  if (found.length > 0) {
    report(
      '検査を緩める変更があります。- は消えた検査、+ は代わりに足した検査と、増えた例外や権限です。',
      '```diff',
      ...[...Map.groupBy(found, (item) => item.slice(0, 120))].map(([item, { length }]) =>
        length > 1 ? `${item} (${length}件)` : item,
      ),
      '```',
    );
  }
  const waiting = found.length > 0 && !(await isApproved(found, RUN_NAME, BRANCH));
  report(
    waiting
      ? 'マージにはオーナーの承認が必要です。緩めずに直せないか見直し、必要なら理由をPRの本文に書いてください。ほかの変更は、別のPRに分けると待たずにマージできます。'
      : '新しく承認が必要な変更はありません。',
  );
  appendFileSync(GITHUB_OUTPUT, `loosened=${waiting}\n`);
}
