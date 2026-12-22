import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const checkName = 'Workers Builds: dice-spec-v2';
const title = '本番デプロイが失敗しています';

/**
 * main のコミットのデプロイが終わるのを待ち、失敗なら issue で知らせ、成功なら知らせた issue を閉じる。
 * @param {{ apiUrl: string, serverUrl: string, repository: string, sha: string, token: string, timeoutMs?: number, intervalMs?: number }} options
 */
export const reportDeploy = async ({
  apiUrl,
  serverUrl,
  repository,
  sha,
  token,
  timeoutMs = 30 * 60_000,
  intervalMs = 30_000,
}) => {
  const api = async (path, method = 'GET', body) => {
    const response = await fetch(`${apiUrl}/repos/${repository}/${path}`, {
      method,
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`GitHub API が失敗しました: ${method} ${path} (${response.status})`);
    return response.json();
  };

  const report = async (timedOut) => {
    // 続けて push すると途中のビルドは省略され、結果が残らないことがある。最新のコミットのジョブに任せる。
    // 1ページ目には変更したファイルの差分が付くため、2ページ目を読む。
    const { status: main } = await api(`compare/${sha}...main?per_page=1&page=2`);
    if (main === 'ahead' || main === 'diverged') return '新しいコミットがあるため、結果を待たずに終了します。';

    const { check_runs: runs } = await api(`commits/${sha}/check-runs?check_name=${encodeURIComponent(checkName)}`);
    const completed = runs[0]?.status === 'completed';
    if (!completed && !timedOut) return undefined;
    const conclusion = completed ? runs[0].conclusion : 'timed_out';
    if (conclusion === 'skipped' || conclusion === 'cancelled') return `デプロイは行われませんでした (${conclusion})。`;

    // 公開リポジトリでは誰でも同じ題の issue を作れる。
    const issues = await api(`issues?state=open&creator=${encodeURIComponent('github-actions[bot]')}&per_page=100`);
    const issue = issues.find((candidate) => candidate.title === title);
    if (conclusion === 'success') {
      if (issue) await api(`issues/${issue.number}`, 'PATCH', { state: 'closed', state_reason: 'completed' });
      return 'デプロイが成功しました。';
    }

    const body = [
      completed
        ? '本番デプロイが失敗しました。'
        : `本番デプロイの結果を、${timeoutMs / 60_000}分待っても確認できません。`,
      '',
      `- コミット: ${sha}`,
      `- ビルド: ${runs[0]?.details_url ?? `${serverUrl}/${repository}/commit/${sha}/checks`}`,
      `- 次に見る場所: ビルドのログの最後のエラーと、[デプロイの手順](${serverUrl}/${repository}/blob/main/docs/workflow.md)`,
    ].join('\n');
    if (issue) await api(`issues/${issue.number}/comments`, 'POST', { body });
    else await api('issues', 'POST', { title, body, assignees: [repository.split('/')[0]] });
    return `issue で知らせました (${conclusion})。`;
  };

  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const timedOut = Date.now() >= deadline;
    try {
      const message = await report(timedOut);
      if (message) {
        console.log(message);
        return;
      }
    } catch (error) {
      if (timedOut) throw error;
      console.warn(error.message);
    }
    await sleep(intervalMs);
  }
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await reportDeploy({
    apiUrl: process.env.GITHUB_API_URL,
    serverUrl: process.env.GITHUB_SERVER_URL,
    repository: process.env.GITHUB_REPOSITORY,
    sha: process.env.GITHUB_SHA,
    token: process.env.GITHUB_TOKEN,
  });
}
