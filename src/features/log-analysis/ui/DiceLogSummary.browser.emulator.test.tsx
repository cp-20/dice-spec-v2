import { act, cleanup, fireEvent, render, screen, within, waitFor } from '@testing-library/react';

import { getFirebaseAuth } from '@/shared/lib/firebase/auth';
import { signOutWithGuard } from '@/shared/lib/firebase/signOut';
import { BrowserApp } from '@/test/BrowserApp';
import { setupFirebaseIntegration, withRestrictedFirestore } from '@/test/firebase';

import { DiceLogSummaryView } from './DiceLogSummary';

const firebase = setupFirebaseIntegration();
const skill = (
  skillName: string | null,
  target: number,
  evaluationStatus: 'success' | 'failure' | 'other' = 'success',
) => ({ skillName, target, evaluationStatus });
const rolls = [
  skill('聞き耳', 80),
  skill('聞き耳', 20, 'failure'),
  skill('聞き耳', 50),
  skill('目星', 30),
  skill('目星', 30, 'failure'),
  skill('図書館', 65),
  skill('図書館', 65),
  skill('B', 40),
  skill('A', 50),
  skill(null, 10, 'failure'),
  skill('聞き耳', 99, 'other'),
  skill('除外', 45, 'other'),
];
const rows = () =>
  within(screen.getByRole('table'))
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    );
const promotion = () => screen.queryByRole('link', { name: 'PROプランをはじめる' });
afterEach(cleanup);

test('技能ごとに成功と失敗を合算し、評価なしを除く。回数、成功率、技能名の順で並べ、PROは末尾まで表示する', async () => {
  await firebase.seedUser({ plan: 'pro', stripeSubscriptionId: 'sub_pro' });
  render(
    <BrowserApp>
      <DiceLogSummaryView results={rolls} />
    </BrowserApp>,
  );
  await waitFor(() =>
    expect(rows()).toEqual([
      ['聞き耳', '20-80', '66.7% (2/3)'],
      ['図書館', '65', '100% (2/2)'],
      ['目星', '30', '50% (1/2)'],
      ['A', '50', '100% (1/1)'],
      ['B', '40', '100% (1/1)'],
      ['不明な技能', '10', '0% (0/1)'],
    ]),
  );
  expect(promotion()).toBeNull();
  await act(async () => {
    await signOutWithGuard(getFirebaseAuth());
  });
  await screen.findByText('ほか2件の技能はPROプランで見られます');
  expect(rows().map((row) => row[0])).toEqual(['聞き耳', '図書館', '目星', 'A']);
});

test('アカウント情報を取得できないときはPROプランを勧めず、省いた技能があることを伝え、再試行すると末尾まで表示する', async () => {
  await firebase.seedUser({ plan: 'pro' });
  await withRestrictedFirestore('none', async () => {
    render(
      <BrowserApp>
        <DiceLogSummaryView results={rolls} />
      </BrowserApp>,
    );
    await screen.findByText('アカウント情報を取得できないため、ほか2件の技能を表示できません。');
    expect(rows()).toHaveLength(4);
    expect(promotion()).toBeNull();
  });
  fireEvent.click(screen.getByRole('button', { name: '再試行' }));
  await waitFor(() => expect(rows()).toHaveLength(6));
  expect(promotion()).toBeNull();
});

test('無料では1件から案内を重ねる。成否がある技能が0件なら案内を出さない', async () => {
  await firebase.seedUser();
  const summary = (results: typeof rolls) => (
    <BrowserApp>
      <DiceLogSummaryView results={results} />
    </BrowserApp>
  );
  const { rerender } = render(summary([skill('判定なし', 0, 'other')]));
  expect(screen.getByText('サマリー可能な技能ロールがありません')).toBeTruthy();
  expect(promotion()).toBeNull();
  rerender(summary(rolls.slice(0, 1)));
  expect(rows()).toEqual([['聞き耳', '80', '100% (1/1)']]);
  expect(await screen.findByText('技能サマリーはPROプランですべて見られます')).toBeTruthy();
  expect(promotion()!.getAttribute('href')).toBe('/pricing');
  expect(promotion()!.querySelector('button')).toBeNull();
  window.dataLayer = [];
  promotion()!.addEventListener('click', (event) => event.preventDefault(), { once: true });
  fireEvent.click(promotion()!);
  expect(window.dataLayer.map((value) => Array.from(value as IArguments))).toContainEqual([
    'event',
    'select_promotion',
    { promotion_id: 'pro', creative_slot: 'skill_summary' },
  ]);
});
