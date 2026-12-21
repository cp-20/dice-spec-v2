import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createStore, Provider } from 'jotai';
import { commands, userEvent } from 'vitest/browser';

import { diceExpecter } from '@/features/dice-expectation/expecter';
import { click, selectOption } from '@/test/browserActions';

import { PreDefinedExpectResultDistributionChart } from './_components/ExpectResultDistributionChart';
import ExpectPage, { generateMetadata } from './page';

const mount = (store = createStore()) =>
  render(
    <Provider store={store}>
      <ExpectPage />
    </Provider>,
  );
const input = () => screen.getByRole<HTMLInputElement>('textbox', { name: '計算式' });
const calculate = () => fireEvent.click(screen.getByRole('button', { name: '計算' }));
const change = (value: string) => fireEvent.change(input(), { target: { value } });
const stat = (label: string, root: HTMLElement = document.body) =>
  within(root).getByText(label, { selector: 'p' }).nextElementSibling?.textContent;
const events = () =>
  window.dataLayer.map((entry) => Array.from(entry as IArguments)).filter(([, name]) => name === 'diceExpecter');
const chart = () => screen.findByRole('img', { name: '確率分布' });
const field = (label: string) => screen.getByRole<HTMLInputElement>('spinbutton', { name: label });
const setNumber = (label: string, value: string) => {
  const input = field(label);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};
const selectTab = async (name: string) => {
  screen.getByRole('heading', { name: 'システム別予測' }).scrollIntoView();
  await click(await screen.findByRole('tab', { name }));
};
beforeEach(() => {
  window.dataLayer = [];
});
afterEach(cleanup);

test('入力の変更が止まったら最後の式だけ計算し、キーボードで確率を読める', async () => {
  mount();
  expect(stat('平均値')).toBe('-');
  change('1d');
  change(' 2d6 >= 9.5 ');
  await waitFor(() => expect(stat('確率')).toBe('16.667%'));
  expect(stat('平均値')).toBe('7');
  expect(stat('標準偏差')).toBe('2.415');
  expect(stat('分散')).toBe('5.833');
  expect(stat('範囲')).toBe('2 - 12');
  expect(stat('信頼区間 (P95)')).toBe('2 - 12');
  const plot = await chart();
  expect(screen.getByText('目標範囲: 9.5以上')).toBeTruthy();
  fireEvent.focus(plot);
  fireEvent.keyDown(plot, { key: 'Home' });
  expect(await screen.findByText('出目 2')).toBeTruthy();
  expect(screen.getByText('2.78%')).toBeTruthy();
  for (let value = 3; value <= 12; value++) {
    fireEvent.keyDown(plot, { key: 'ArrowRight' });
    expect(screen.getByText(`出目 ${value}`)).toBeTruthy();
  }
  fireEvent.keyDown(plot, { key: 'ArrowLeft' });
  expect(screen.getByText('出目 11')).toBeTruthy();
  expect(events()).toEqual([['event', 'diceExpecter', { param: '2D6 >= 9.5' }]]);
  change('');
  await waitFor(() => expect(stat('平均値')).toBe('-'));
  expect(screen.queryByRole('img', { name: '確率分布' })).toBeNull();
  expect(events()).toHaveLength(1);
});

test('計算待ちで画面を離れると自動計算を止め、再表示時に入力した式の計算を再開する', async () => {
  const store = createStore();
  const page = mount(store);
  change('1d6');
  calculate();
  change('2d6');
  page.unmount();
  await new Promise((resolve) => setTimeout(resolve, 550));
  expect(events()).toEqual([['event', 'diceExpecter', { param: '1D6' }]]);

  mount(store);
  expect(input().value).toBe('2d6');
  expect(stat('平均値')).toBe('3.5');
  await waitFor(() => expect(stat('平均値')).toBe('7'));
  expect(events()).toHaveLength(2);
});

test('再計算直後も、前の式と同じ出目には新しい確率を表示し、矢印1回で次に進む', async () => {
  mount();
  for (const [formula, probability] of [
    ['1d6', '16.7%'],
    ['1d1000', '0.1%'],
  ] as const) {
    change(formula);
    calculate();
    const plot = await chart();
    fireEvent.keyDown(plot, { key: 'Home' });
    expect(screen.getByText('出目 1')).toBeTruthy();
    expect(screen.getByRole('status', { name: /出目/ }).textContent).toContain(probability);
    fireEvent.keyDown(plot, { key: 'ArrowRight' });
    expect(screen.getByText('出目 2')).toBeTruthy();
  }
});

test('自動計算待ちの手動実行や例の選択は二重計算せず、それぞれ1回だけ記録する', async () => {
  mount();
  change(' 1d ');
  calculate();
  expect(stat('平均値')).toBe('3.5');
  expect(stat('確率')).toBe('-');
  await click(screen.getByText('ダイス・サイコロの期待値一覧'));
  await click(screen.getByRole('button', { name: '3d6を計算' }));
  expect(input().value).toBe('3d6');
  expect(document.activeElement).toBe(input());
  expect(stat('平均値')).toBe('10.5');
  await act(async () => new Promise((resolve) => setTimeout(resolve, 600)));
  expect(events()).toEqual([
    ['event', 'diceExpecter', { param: '1D' }],
    ['event', 'diceExpecter', { param: '3D6' }],
  ]);
});

test('動きを減らす設定では、計算例の選択と同時に入力欄が画面に戻りフォーカスを受け取る', async () => {
  await commands.setReducedMotion(true);
  try {
    mount();
    await click(screen.getByText('ダイス・サイコロの期待値一覧'));
    const example = screen.getByRole('button', { name: '3d6を計算' });
    const spacer = document.createElement('div');
    spacer.style.height = '150vh';
    example.before(spacer);
    example.scrollIntoView({ behavior: 'instant' });
    expect(input().getBoundingClientRect().bottom).toBeLessThan(0);
    fireEvent.click(example);
    expect(document.activeElement).toBe(input());
    expect(input().getBoundingClientRect().top).toBeGreaterThanOrEqual(0);
    expect(input().getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
  } finally {
    await commands.setReducedMotion(false);
  }
});

test('自動計算を止めれば入力だけでは更新せず、Enterで実行してから再開できる', async () => {
  mount();
  const auto = screen.getByRole('checkbox', { name: '変更時に自動で再計算' });
  await click(auto);
  change('1d6<=2.5');
  await act(async () => new Promise((resolve) => setTimeout(resolve, 550)));
  expect(events()).toEqual([]);
  await click(input());
  await act(async () => userEvent.keyboard('{Enter}'));
  expect(stat('確率')).toBe('33.333%');
  expect(await screen.findByText('目標範囲: 2.5以下')).toBeTruthy();
  change('42');
  await click(auto);
  await waitFor(() => expect(stat('平均値')).toBe('42'));
  expect(await chart()).toBeTruthy();
  expect(stat('範囲')).toBe('42 - 42');
});

test('不正な式・分布の上限超過・再入力を区別し、古い統計とグラフを残さない', async () => {
  mount();
  change('5d6');
  calculate();
  expect(await chart()).toBeTruthy();
  for (const invalid of ['1d0', '1 2d6', '1d 6']) {
    change(invalid);
    calculate();
    expect(screen.getByRole('alert').textContent).toContain('計算式を確認してください');
    expect(input().getAttribute('aria-invalid')).toBe('true');
    expect(stat('平均値')).toBe('-');
    expect(screen.queryByRole('img', { name: '確率分布' })).toBeNull();
  }
  change('1d1000000');
  calculate();
  expect(screen.getByRole('alert').textContent).toContain('10,000通り');
  change('1d1000+1d1001');
  calculate();
  expect(screen.getByRole('alert').textContent).toMatch(/計算量の上限.*100万組/);
  expect(input().value).toBe('1d1000+1d1001');
  expect(stat('平均値')).toBe('-');
  change('11d100-11d100');
  calculate();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(stat('範囲')).toBe('-1089 - 1089');
  change('1d');
  calculate();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(stat('平均値')).toBe('3.5');
});

test.each([
  ['>=0.30000000000000000001', '0.30000000000000000001以上', '33.333%', 1],
  ['<=0.29999999999999999999', '0.29999999999999999999以下', '33.333%', 1],
  ['<=0.3', '0.3以下', '66.667%', 2],
  ['>=0.5', '0.5以上', '0%', 0],
] as const)('出目0.2、0.3、0.4に対して%sを満たす点だけを目標色で1回ずつ描く', async (comparison, label, rate, n) => {
  mount();
  change('1d3/10+1/10' + comparison);
  calculate();
  expect(stat('確率')).toBe(rate);
  const plot = await chart();
  expect(screen.getByText('目標範囲: ' + label)).toBeTruthy();
  expect(plot.querySelectorAll('circle[fill="#334155"]')).toHaveLength(n);
  expect(plot.querySelectorAll('circle[fill="#64748b"]')).toHaveLength(3 - n);
});

test('マウスで出目をクリックするとグラフの外に移動しても説明が残り、外をクリックすると閉じる', async () => {
  mount();
  change('1d6');
  calculate();
  const plot = await chart();
  await waitFor(() => expect(plot.querySelectorAll('circle')).toHaveLength(6));
  const { left, top } = plot.getBoundingClientRect();
  const dots = Array.from(plot.querySelectorAll('circle'), (dot) => dot.getBoundingClientRect()).sort(
    (a, b) => a.x - b.x,
  );
  const { x, y, width, height } = dots[3];
  await act(async () => userEvent.click(plot, { position: { x: x + width / 2 - left, y: y + height / 2 - top } }));
  const tip = () => screen.queryByRole('status', { name: /出目/ });
  expect(tip()?.textContent).toContain('出目 4');
  await act(async () => userEvent.hover(input()));
  expect(tip()?.textContent).toContain('出目 4');
  await click(input());
  await waitFor(() => expect(tip()).toBeNull());
});

test('タッチからマウスのクリックが生成されても選択を切り替え、閉じた点を再び選べる', async () => {
  await commands.setReducedMotion(true);
  try {
    mount();
    change('1d6');
    calculate();
    const plot = await chart();
    await waitFor(() => expect(plot.querySelectorAll('circle')).toHaveLength(6));
    const dots = [...plot.querySelectorAll('circle')].sort(
      (a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x,
    );
    const tap = (dot: SVGCircleElement) => {
      const { x, y, width, height } = dot.getBoundingClientRect();
      const point = { clientX: x + width / 2, clientY: y + height / 2 };
      fireEvent.pointerDown(dot, { ...point, pointerType: 'touch' });
      fireEvent.pointerUp(dot, { ...point, pointerType: 'touch' });
      fireEvent.click(dot, point);
    };
    const tip = () => screen.queryByRole('status', { name: /出目/ });
    tap(dots[1]);
    expect(tip()?.textContent).toContain('出目 2');
    fireEvent.keyDown(plot, { key: 'ArrowRight' });
    expect(tip()?.textContent).toContain('出目 3');
    tap(dots[2]);
    expect(tip()).toBeNull();
    tap(dots[1]);
    tap(dots[3]);
    expect(tip()?.textContent).toContain('出目 4');
    tap(dots[3]);
    expect(tip()).toBeNull();
    tap(dots[1]);
    fireEvent.pointerDown(document.body, { pointerType: 'touch' });
    expect(tip()).toBeNull();
    tap(dots[1]);
    expect(tip()?.textContent).toContain('出目 2');
  } finally {
    await commands.setReducedMotion(false);
  }
});

test('記事のグラフは有効な式だけに表示し、読み込み前後で続きの文章の位置を変えない', async () => {
  const view = render(<PreDefinedExpectResultDistributionChart result={diceExpecter('()')} />);
  expect(view.container.childElementCount).toBe(0);
  view.rerender(<PreDefinedExpectResultDistributionChart result={diceExpecter('1d101')} />);
  const before = view.container.getBoundingClientRect().height;
  expect(await chart()).toBeTruthy();
  expect(screen.getByText(/信頼区間 .*3~99/)).toBeTruthy();
  expect(view.container.getBoundingClientRect().height).toBe(before);
});

test('クトゥルフ神話TRPGの対抗ロールは少数側の確率も読み取れる', async () => {
  mount();
  await selectTab('クトゥルフ神話TRPG');
  expect(screen.getByText('能動側 50%')).toBeTruthy();
  setNumber('能動側の能力値', '19.8');
  expect(field('能動側の能力値').value).toBe('19');
  expect(screen.getByText('受動側 5%')).toBeTruthy();
  setNumber('受動側の能力値', '28');
  expect(screen.getByText('能動側 5%')).toBeTruthy();
  fireEvent.change(field('受動側の能力値'), { target: { value: '' } });
  expect(field('受動側の能力値').value).toBe('');
  fireEvent.blur(field('受動側の能力値'));
  expect(field('受動側の能力値').value).toBe('28');
});

test('新クトゥルフの対抗と単独の技能値や補正を独立して変更できる', async () => {
  mount();
  await selectTab('新クトゥルフ神話TRPG');
  expect(stat('成功率')).toBe('60%');
  expect(stat('平均')).toBe('50.5');
  setNumber('能動側の技能値', '1000');
  setNumber('受動側の技能値', '0');
  expect(field('能動側の技能値').value).toBe('100');
  expect(field('受動側の技能値').value).toBe('1');
  await selectOption(screen.getByLabelText('能動側の補正'), 'ボーナス2');
  await selectOption(screen.getByLabelText('受動側の補正'), 'ペナルティ2');
  expect(stat('成功率')).toBe('60%');
  setNumber('技能値', '50.9');
  await selectOption(screen.getByLabelText('補正'), 'ボーナス1');
  expect(stat('成功率')).toBe('75%');
  await selectOption(screen.getByLabelText('補正'), 'ペナルティ1');
  expect(stat('成功率')).toBe('25%');
});

test('新クトゥルフの成功率が中間の値なら、小数第1位が偶数になる側へ丸める', async () => {
  mount();
  await selectTab('新クトゥルフ神話TRPG');
  await selectOption(screen.getByLabelText('補正'), 'ペナルティ2');
  // 全1万通りのうち、技能値45では945通り、55では1705通り、65では2795通りが成功する。
  setNumber('技能値', '45');
  expect(stat('成功率')).toBe('9.4%');
  setNumber('技能値', '55');
  expect(stat('成功率')).toBe('17%');
  setNumber('技能値', '65');
  expect(stat('成功率')).toBe('28%');
  await selectOption(screen.getByLabelText('補正'), 'ボーナス2');
  expect(stat('成功率')).toBe('95.4%');
});

test('エモクロアでは1個・目標値1で成功は1の出目だけ、10はファンブル', async () => {
  mount();
  await selectTab('エモクロアTRPG');
  setNumber('ダイス数', '1.8');
  setNumber('目標値', '1.2');
  expect(stat('成功率')).toBe('10%');
  expect(stat('平均成功数')).toBe('0.1');
  expect(screen.getByText('ファンブル').parentElement?.textContent).toContain('10%');
  setNumber('ダイス数', '5');
  setNumber('目標値', '7');
  // 成功数1の確率は7.85%。
  expect(screen.getByText('成功').parentElement?.textContent).toContain('7.8%');
  setNumber('ダイス数', '34');
  expect(field('ダイス数').value).toBe('20');
});

test('ダブルクロスは修正値を負でもゼロ方向に丸め、グラフの閾値にかかわらず達成率と平均に反映する', async () => {
  mount();
  await selectTab('ダブルクロス3rd');
  setNumber('ダイス数', '10');
  expect(screen.getByText('49')).toBeTruthy();
  expect(screen.queryByText('49以上')).toBeNull();
  setNumber('ダイス数', '1');
  setNumber('クリティカル値', '2.5');
  setNumber('修正値', '-2.8');
  setNumber('目標値', '0.8');
  expect(field('修正値').value).toBe('-2');
  expect(stat('達成率')).toBe('90%');
  expect(stat('平均達成値')).toBe('89');
  setNumber('ダイス数', '40');
  setNumber('目標値', '-1');
  expect(stat('達成率')).toBe('100%');
  expect(screen.getByText(/以上$/)).toBeTruthy();
});

test('ダブルクロスは振り足しで生じる丸め誤差があっても、達成率と出目の確率を偶数側へ丸める', async () => {
  mount();
  await selectTab('ダブルクロス3rd');
  setNumber('ダイス数', '1');
  setNumber('目標値', '36');
  // クリティカル3回の後に6以上を出す確率はC値10で0.05%、C値8で1.35%。
  expect(stat('達成率')).toBe('0%');
  setNumber('クリティカル値', '8');
  expect(stat('達成率')).toBe('1.4%');
  setNumber('クリティカル値', '6');
  // C値6で33になる確率は (1/2)^3 × (1/10) = 1.25%。
  expect(screen.getByText('33').parentElement?.textContent).toContain('1.2%');
});

test('個数が範囲を外れたら入力欄にフォーカスがあるうちに上下限へ戻す', async () => {
  mount();
  await selectTab('ダブルクロス3rd');
  const count = field('ダイス数');
  await click(count);
  for (const [value, limit] of [
    ['0', '1'],
    ['41', '40'],
  ]) {
    fireEvent.change(count, { target: { value } });
    expect(count.value).toBe(limit);
    expect(document.activeElement).toBe(count);
  }
});

test('修正値をキーボードで小数第2位まで打ち込んでも、小数部分を整数に連結しない', async () => {
  mount();
  await selectTab('ダブルクロス3rd');
  const modifier = field('修正値');
  const before = Number(stat('平均達成値'));
  await click(modifier);
  await act(async () => userEvent.keyboard('{Control>}a{/Control}{Backspace}-2.89'));
  expect(Number(stat('平均達成値'))).toBeCloseTo(before - 2, 3);
  await act(async () => userEvent.keyboard('{Enter}'));
  expect(modifier.value).toBe('-2');
  expect(document.activeElement).toBe(modifier);
  await act(async () => userEvent.keyboard('{Control>}a{/Control}2.99{Tab}'));
  expect(modifier.value).toBe('2');
});

test('計算ページの共有先は入力式を含まない正規 URL を使う', async () => {
  const metadata = await generateMetadata({ params: Promise.resolve({}), searchParams: Promise.resolve({ q: '2d6' }) });
  expect(metadata.alternates?.canonical).toBe('https://dicespec.app/expect');
  expect(metadata.openGraph?.url).toBe('https://dicespec.app/expect');
});
