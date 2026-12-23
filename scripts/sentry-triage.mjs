import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const project = 'cp20/dice-spec-v2';

// 公開リポジトリでは誰でも fork から PR を作れるため、対応済みの根拠にしない。
const fixes = ({ title, body, isCrossRepository }, id) =>
  !isCrossRepository && new RegExp(String.raw`\bfixes:? +${id}\b`, 'i').test(`${title}\n${body}`);

const signalProblems = ({ release, entries }) => {
  const frames = entries
    .filter(({ type }) => type === 'exception')
    .flatMap(({ data }) => data.values.flatMap(({ stacktrace }) => stacktrace?.frames ?? []));
  // ビルドが生成したコードの位置は、ソースマップが当たっていても元のファイルに戻らない。
  const at = (path) => frames.some(({ absPath }) => absPath?.includes(path));
  return [
    ...(release ? [] : ['リリースが記録されていない']),
    ...(at('/_next/static/') && !at('/node_modules/') && !at('/src/') ? ['ソースマップが当たっていない'] : []),
  ];
};

export const triage = ({ issues, pullRequests, contains }) => {
  const pending = [];
  const waiting = [];
  for (const issue of issues) {
    const release = issue.event.release?.version;
    const related = pullRequests.filter((pullRequest) => fixes(pullRequest, issue.shortId));
    const unfinished = related.find(
      ({ state, mergedAt, mergeCommit }) =>
        state === 'OPEN' ||
        (state === 'MERGED' && (issue.lastSeen < mergedAt || (release && !contains(release, mergeCommit.oid)))),
    );
    if (unfinished) {
      waiting.push({ id: issue.shortId, state: unfinished.state, pullRequest: unfinished.url });
      continue;
    }
    pending.push({
      id: issue.shortId,
      title: issue.title,
      url: issue.permalink,
      count: Number(issue.count),
      users: issue.userCount,
      firstSeen: issue.firstSeen,
      lastSeen: issue.lastSeen,
      release,
      recurredAfter: related.filter(({ state }) => state === 'MERGED').map(({ url }) => url),
      signalProblems: signalProblems(issue.event),
    });
  }
  return { pending, waiting };
};

const json = (command, args) => JSON.parse(execFileSync(command, args, { encoding: 'utf8', maxBuffer: 2 ** 28 }));

const pullRequestFields = 'title,body,state,url,mergedAt,mergeCommit,isCrossRepository';

const shortIdPrefix = (id) => id.slice(0, id.lastIndexOf('-'));

const collect = () => {
  const list = `issue list ${project} --query is:unresolved --limit 100 --fresh --json`;
  const ids = json('sentry', list.split(' ')).data.map(({ shortId }) => shortId);
  if (ids.length === 0) return { issues: [], pullRequests: [] };
  execFileSync('git', ['fetch', '--quiet', 'origin', 'main']);
  return {
    issues: [json('sentry', ['issue', 'view', ...ids, '--fresh', '--json'])].flat(),
    pullRequests: json(
      'gh',
      `pr list --state all --limit 1000 --search ${shortIdPrefix(ids[0])} --json ${pullRequestFields}`.split(' '),
    ),
  };
};

// 手元にないコミットのリリースは修正前と断定できないため、含むものとして調査の対象に残す。
const contains = (release, commit) =>
  spawnSync('git', ['merge-base', '--is-ancestor', commit, release], { stdio: 'ignore' }).status !== 1;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // 件名は外部から送れる文字列なので、改行などで他の項目を装えないよう JSON で出す。
  console.log(JSON.stringify(triage({ ...collect(), contains }), null, 2));
}
