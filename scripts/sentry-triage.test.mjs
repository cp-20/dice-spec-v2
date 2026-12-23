import { expect, test } from 'vitest';

import { triage } from './sentry-triage.mjs';

const id = 'DICE-SPEC-V2-1A';
const issue = (event = {}, rest = {}) => ({
  shortId: id,
  title: 'TypeError: 計算に失敗しました',
  permalink: 'https://example.test/1',
  count: '3',
  userCount: 2,
  firstSeen: '2026-12-01T00:00:00Z',
  lastSeen: '2026-12-10T00:00:00Z',
  event: { release: { version: 'released' }, entries: [], ...event },
  ...rest,
});
const pullRequest = (rest = {}) => ({
  title: 'fix: 計算の失敗を直す',
  body: `Fixes ${id}`,
  state: 'MERGED',
  url: 'https://example.test/pull/1',
  mergedAt: '2026-12-05T00:00:00Z',
  mergeCommit: { oid: 'fix' },
  isCrossRepository: false,
  ...rest,
});
const run = (issues, pullRequests, released = true) => triage({ issues, pullRequests, contains: () => released });

test('未対応の issue だけを、発生状況とともに調査の対象にする', () => {
  expect(run([], [])).toEqual({ pending: [], waiting: [] });
  expect(run([issue()], [pullRequest({ body: `Fixes ${id}2` })])).toEqual({
    pending: [
      {
        id,
        title: 'TypeError: 計算に失敗しました',
        url: 'https://example.test/1',
        count: 3,
        users: 2,
        firstSeen: '2026-12-01T00:00:00Z',
        lastSeen: '2026-12-10T00:00:00Z',
        release: 'released',
        recurredAfter: [],
        signalProblems: [],
      },
    ],
    waiting: [],
  });
});

test.each([
  ['修正の PR が開いている', pullRequest({ state: 'OPEN', mergedAt: null, mergeCommit: null }), true],
  ['修正をマージした後に発生していない', pullRequest({ mergedAt: '2026-12-11T00:00:00Z' }), true],
  ['修正を含まないリリースで発生した', pullRequest(), false],
])('%s issue は重ねて調査しない', (_, related, released) => {
  const state = related.state;
  expect(run([issue()], [related], released)).toEqual({
    pending: [],
    waiting: [{ id, state, pullRequest: related.url }],
  });
});

test.each([
  ['修正を含むリリースで再発した', pullRequest(), ['https://example.test/pull/1']],
  ['修正の PR が取り下げられた', pullRequest({ state: 'CLOSED', mergedAt: null, mergeCommit: null }), []],
  ['外部の fork の PR だけが修正を名乗っている', pullRequest({ state: 'OPEN', isCrossRepository: true }), []],
])('%s issue は調査の対象に戻す', (_, related, recurredAfter) => {
  expect(run([issue()], [related]).pending).toMatchObject([{ id, recurredAfter }]);
});

test('修正の公開を判断できない、リリースやソースマップの欠けを知らせる', () => {
  const chunk = 'app:///_next/static/chunks/a.js';
  const failure = (...paths) => ({
    entries: [
      { type: 'breadcrumbs' },
      { type: 'exception', data: { values: [{ stacktrace: { frames: paths.map((absPath) => ({ absPath })) } }, {}] } },
    ],
  });
  const problems = (event) => run([issue(event)], [pullRequest()], !event.release).pending[0]?.signalProblems;
  expect(problems({ release: null, ...failure(chunk) })).toEqual([
    'リリースが記録されていない',
    'ソースマップが当たっていない',
  ]);
  expect(problems(failure(chunk, 'app:///src/app/page.tsx'))).toEqual([]);
  expect(problems(failure(chunk, 'app:///node_modules/react/index.js'))).toEqual([]);
});
