// CIで実行するテストを選ぶ。省略できると確認できた場合だけ省き、判定できないときはすべて実行する。
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const documents =
  /^(?:docs|plans|\.agents|\.claude|\.vscode)\/|^[^/]+\.md$|^\.github\/PULL_REQUEST_TEMPLATE\.md$|^LICENSE$/;
const rulesInputs =
  /^firebase\/|^src\/(?:features\/(?:ccfolia\/model|user\/displayName|log-analysis\/model)|shared\/lib\/env|test\/firebaseConfig)\.ts$|^(?:\.(?:java|node)-version|package\.json|pnpm-workspace\.yaml|pnpm-lock\.yaml|vitest\.(?:config|projects|unit)\.ts|\.github\/workflows\/ci\.yml|\.github\/actions\/setup\/.*|scripts\/ci-plan\.mjs)$/;

const all = { static: true, app: true, rules: true };

export const planForFiles = (files) =>
  files.length === 0
    ? all
    : {
        static: true,
        app: files.some((file) => !documents.test(file)),
        rules: files.some((file) => rulesInputs.test(file)),
      };

// mainの内容が、CIに成功したPRの内容と完全に一致するときだけ再実行を省く。
// 非公開forkからのマージはCIもブランチ保護も通らないため、対応するPRが見つからず全テストの対象になる。
export const planForPush = async ({ apiUrl, repository, sha, token }) => {
  const api = async (path) => {
    const response = await fetch(`${apiUrl}/repos/${repository}/${path}`, {
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw new Error(`GitHub API が失敗しました: ${path} (${response.status})`);
    return response.json();
  };
  const treeOf = async (ref) => (await api(`commits/${ref}`)).commit.tree.sha;

  const tree = await treeOf(sha);
  for (const { head, merged_at: mergedAt } of await api(`commits/${sha}/pulls`)) {
    if (!mergedAt || (await treeOf(head.sha)) !== tree) continue;
    const runs = await api(`actions/workflows/ci.yml/runs?event=pull_request&status=success&head_sha=${head.sha}`);
    if (runs.total_count > 0) return { static: false, app: false, rules: false };
  }
  return all;
};

const planForEvent = async (env) => {
  if (env.GITHUB_EVENT_NAME === 'pull_request') {
    // チェックアウトしたコミットはbaseとのマージ結果で、第1親がbaseになる。
    const diff = execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', 'HEAD^1', 'HEAD'], {
      encoding: 'utf8',
    });
    return planForFiles(diff.split('\0').filter(Boolean));
  }
  if (env.GITHUB_EVENT_NAME === 'push') {
    return planForPush({
      apiUrl: env.GITHUB_API_URL,
      repository: env.GITHUB_REPOSITORY,
      sha: env.GITHUB_SHA,
      token: env.GITHUB_TOKEN,
    });
  }
  return all;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const plan = await planForEvent(process.env).catch((error) => {
    console.log(`::warning::実行するテストを判定できないため、すべて実行します: ${error.message}`);
    return all;
  });
  const lines = Object.entries(plan).map(([name, value]) => `${name}=${value}\n`);
  process.stdout.write(lines.join(''));
  appendFileSync(process.env.GITHUB_OUTPUT, lines.join(''));
}
