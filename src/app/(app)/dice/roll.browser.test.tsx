import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { createStore, Provider } from 'jotai';
import { userEvent } from 'vitest/browser';

import { SimpleDiceOutput } from '@/features/dice/SimpleDiceOutput';
import { DiceOutput } from '@/features/dice/ui/DiceOutput';
import { diceLogsAtom } from '@/features/dice/ui/hooks/diceLogs';
import { useDiceRoll } from '@/features/dice/ui/hooks/useDiceRoll';
import { gameSystemAtom, systemIdAtom } from '@/features/dice/ui/hooks/useGameSystem';
import { useSimpleDiceRoll } from '@/features/dice/ui/hooks/useSimpleDiceRoll';
import { DiceD100, DiceGeneric } from '@/shared/components/elements/Dice';
import { Toaster } from '@/shared/components/ui/toaster';
import { loadGameSystem } from '@/shared/lib/bcdice/loader';
import { click, expectNotice } from '@/test/browserActions';
import { fillStorage } from '@/test/browserStorage';

import DicePage, { generateMetadata } from './page';

const mount = async (store = createStore()) =>
  render(
    <Provider store={store}>
      <DicePage />
      <Toaster />
    </Provider>,
  );
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const input = () => screen.getByPlaceholderText<HTMLInputElement>('コマンドを入力してください');
const command = (value: string) => fireEvent.change(input(), { target: { value } });
const roll = () => button('ダイスを振る');
const advanced = async (store = createStore()) => {
  const view = await mount(store);
  await click(screen.getByRole('tab', { name: 'アドバンスド' }));
  await screen.findByRole('button', { name: 'DiceBot' });
  await waitFor(() => expect(button('DiceBot').getAttribute('aria-busy')).toBe('false'));
  expect(store.get(gameSystemAtom).status).toBe('ready');
  return view;
};

beforeEach(() => {
  window.dataLayer = [];
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

// 変わった内容だけでなく、中身のある領域が画面に加わったときも読み上げる環境があるため、両方を数える。
const observeAnnouncements = () => {
  const spoken: string[] = [];
  const observer = new MutationObserver((records) => {
    for (const { target, addedNodes } of records) {
      for (const node of addedNodes) {
        const inside = (target as Element).closest('[aria-live]');
        const added = inside ? [node] : (node as Element).querySelectorAll('[aria-live]');
        for (const { textContent } of added) if (textContent) spoken.push(textContent);
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  onTestFinished(() => observer.disconnect());
  return spoken;
};

test('シンプルで振るたびに合計と出目だけを読み上げ、モードを往復しても前の結果は読み直さない', async () => {
  await mount();
  const spoken = observeAnnouncements();
  await click(button('2D6'));
  await click(button('1D100'));
  const [single = [], double = []] = screen
    .getAllByText(/ => /)
    .map((result) => result.textContent!.match(/\d+/g)!.slice(2));
  expect(spoken).toEqual([`合計${double[0]}、出目は${double[1]}、${double[2]}`, `出目は${single[0]}`]);
  await click(screen.getByRole('tab', { name: 'アドバンスド' }));
  await screen.findByRole('button', { name: 'DiceBot' });
  await click(screen.getByRole('tab', { name: 'シンプル' }));
  expect(screen.getAllByText(/ => /)).toHaveLength(2);
  expect(spoken).toHaveLength(2);
});

test('アドバンスドでは同じ結果が続いても1回ずつ読み上げ、開き直したときに履歴を読み上げない', async () => {
  const store = createStore();
  await advanced(store);
  const spoken = observeAnnouncements();
  command('1D1>=1');
  await click(roll());
  await click(button('1D1>=1'));
  expect(spoken).toEqual(['(1D1>=1)、1、成功', '(1D1>=1)、1、成功']);
  cleanup();
  await advanced(store);
  expect(screen.getAllByText('(1D1>=1) ＞ 1 ＞ 成功')).toHaveLength(2);
  expect(spoken).toHaveLength(2);
});

test('シンプルのプリセットで個数と面数が変わり、全ロールの内訳と合計を新しい順に表示する', async () => {
  await mount();
  expect(screen.getByText('ここに結果が表示されます')).toBeTruthy();
  expect(button('ダイスを1個減らす').disabled).toBe(true);
  for (const preset of ['1D6', '2D6', '3D6', '1D100', '2D10', '2D3']) {
    fireEvent.click(button(preset));
    const [count, faces] = preset.split('D').map(Number);
    expect(screen.getByLabelText('ダイスの個数').textContent).toBe(String(count));
    expect(button('ダイスの面数: ' + faces)).toBeTruthy();
    const result = screen.getAllByText(/ => /)[0]!.textContent!;
    const numbers = result
      .match(/\[(.+?)\]/)![1]!
      .split(', ')
      .map(Number);
    expect(numbers).toHaveLength(count!);
    expect(numbers.every((n) => n >= 1 && n <= faces!)).toBe(true);
    const sum = numbers.reduce((a, b) => a + b);
    expect(result).toBe(preset + ' => ' + sum + '[' + numbers.join(', ') + '] => ' + sum);
  }
  expect(screen.getAllByText(/ => /)).toHaveLength(6);
  expect(
    (await generateMetadata({ params: Promise.resolve({}), searchParams: Promise.resolve({}) })).alternates?.canonical,
  ).toBe('https://dicespec.app/dice');
});

test('シンプルに戻ると直前の結果を保持し、変更中だった個数で次のロールを振れる', async () => {
  await mount();
  fireEvent.click(button('2D10'));
  const latest = () => screen.getByRole('figure', { name: '出目と合計' });
  const result = latest().textContent;
  await click(button('ダイスを1個増やす'));
  await click(screen.getByRole('tab', { name: 'アドバンスド' }));
  await screen.findByLabelText('ダイスコマンド');
  await click(screen.getByRole('tab', { name: 'シンプル' }));
  expect(screen.getByLabelText('ダイスの個数').textContent).toBe('3');
  expect(button('ダイスの面数: 10')).toBeTruthy();
  expect(latest().textContent).toBe(result);
  fireEvent.click(button('振る'));
  expect(screen.getAllByText(/ => /).map((row) => row.textContent?.split(' => ')[0])).toEqual(['3D10', '2D10']);
});

test('モードを切り替えると入力中の式を保持し、ページを開き直すと履歴を残して入力を消す', async () => {
  const store = createStore();
  const page = await advanced(store);
  command('1D1');
  await click(roll());
  command('2D6+');
  await click(roll());
  expect(screen.getByText(/式を判定できませんでした/)).toBeTruthy();

  await click(screen.getByRole('tab', { name: 'シンプル' }));
  await click(screen.getByRole('tab', { name: 'アドバンスド' }));
  await screen.findByLabelText('ダイスコマンド');
  expect(input().value).toBe('2D6+');
  expect(input().getAttribute('aria-invalid')).toBe('false');

  page.unmount();
  await advanced(store);
  expect(input().value).toBe('');
  expect(screen.getByText('(1D1) ＞ 1')).toBeTruthy();
});

test('面数の選択と独自入力で空欄・範囲外・小数を送信できず、正しい入力でロールできる', async () => {
  await mount();
  await click(button('ダイスを1個増やす'));
  await click(button('ダイスを1個減らす'));
  for (const faces of [2, 4, 8, 12, 20]) {
    await click(button(/^ダイスの面数/));
    await click(button('D' + faces));
    fireEvent.click(button('振る'));
    expect(screen.getAllByText(/ => /)[0]!.textContent).toContain('1D' + faces + ' => ');
  }
  await click(button(/^ダイスの面数/));
  const custom = screen.getByRole<HTMLInputElement>('spinbutton', { name: 'その他の面数' });
  expect(button('決定').disabled).toBe(true);
  expect(custom.checkValidity()).toBe(false);
  act(() => custom.form!.requestSubmit());
  expect(screen.getByRole('spinbutton', { name: 'その他の面数' })).toBe(custom);
  for (const invalid of ['1', '2.5', '1001']) {
    fireEvent.change(custom, { target: { value: invalid } });
    expect(custom.checkValidity()).toBe(false);
    fireEvent.click(button('決定'));
    expect(document.body.contains(custom)).toBe(true);
  }
  fireEvent.change(custom, { target: { value: '7' } });
  await click(button('決定'));
  for (let i = 0; i < 10; i++) fireEvent.click(button('ダイスを1個増やす'));
  fireEvent.click(button('振る'));
  expect(screen.getByText(/^11D7 =>/)).toBeTruthy();
});

test('百分率ダイスは十の位を00から90、一の位を0から9で表示し、100は00と0になる', () => {
  const view = render(<DiceD100 count={1} />);
  for (let i = 1; i <= 100; i++) {
    view.rerender(<DiceD100 count={i} />);
    const n = i % 100;
    expect(view.container.textContent).toBe(String(n - (n % 10)).padStart(2, '0') + String(n % 10));
  }
  view.rerender(<DiceGeneric count={1000} />);
  expect(screen.getByText('1000')).toBeTruthy();
});

test('失敗時は入力を残し、履歴を更新せず、効果音は判定の成否を問わず結果が出たときだけ再生する', async () => {
  localStorage.setItem('dice-advanced-settings', JSON.stringify({ showHelp: true, playSound: true, volume: 15 }));
  const old = JSON.stringify(Array.from({ length: 102 }, (_, i) => ({ command: '2D' + (i + 1), isFavorite: false })));
  localStorage.setItem('quick-input-items', old);
  await advanced();
  expect(roll().disabled).toBe(true);
  command('invalid');
  expect(roll().disabled).toBe(true);
  expect(screen.getByText('コマンドの形式が不正です')).toBeTruthy();
  act(() => input().form!.requestSubmit());
  expect(input().value).toBe('invalid');
  expect(localStorage.getItem('quick-input-items')).toBe(old);
  const audio = document.querySelector('audio')!;
  const started: number[] = [];
  audio.addEventListener('play', () => started.push(audio.volume));
  command('2D6+');
  await click(roll());
  expect(input().value).toBe('2D6+');
  expect(screen.getByText(/式を判定できませんでした/)).toBeTruthy();
  command('10001D6');
  await click(roll());
  expect(await screen.findByText('一度に振るダイスの数が多すぎます')).toBeTruthy();
  expect(input().value).toBe('10001D6');
  expect(localStorage.getItem('quick-input-items')).toBe(old);
  expect(started).toHaveLength(0);
  expect(audio.paused).toBe(true);
  command('1D1>=2');
  await click(roll());
  expect(input().value).toBe('');
  expect(screen.getByText(/^\(1D1>=2\) ＞/).className).toContain('text-red');
  await waitFor(() => expect(started).toEqual([0.15]));
  audio.pause();
  expect(JSON.parse(localStorage.getItem('quick-input-items')!)).toHaveLength(100);
  command('1D1>=1');
  fireEvent.click(roll());
  expect(screen.getByText(/^\(1D1>=1\) ＞/).className).toContain('text-blue');
  await waitFor(() => expect(started).toEqual([0.15, 0.15]));
  await click(button('1D1>=1をお気に入りに登録'));
  await click(button('1D1>=1'));
  expect(screen.getAllByText(/^\(1D1>=1\) ＞/)).toHaveLength(2);
  await click(button('1D1>=1をお気に入りから削除'));
  expect(button('1D1>=1をお気に入りに登録')).toBeTruthy();
}, 15000);

test('採用する出目の個数が負になる式は履歴に残さず、個数を直せば振れる', async () => {
  await advanced();
  command('2D6KH(1-2)');
  await click(roll());
  expect(screen.getByRole('alert').textContent).toContain('式を判定できませんでした');
  expect(input().value).toBe('2D6KH(1-2)');
  expect(screen.queryByRole('button', { name: '2D6KH(1-2)' })).toBeNull();

  command('2D6KH1');
  await click(roll());
  expect(screen.queryByRole('alert')).toBeNull();
  expect(input().value).toBe('');
  expect(button('2D6KH1')).toBeTruthy();
  expect(screen.getByText(/^\(2D6KH1\) ＞/)).toBeTruthy();
});

test('通常入力とクイック入力は同じ音源の先頭から再生し、消音したら再生しない', async () => {
  localStorage.setItem('dice-advanced-settings', JSON.stringify({ showHelp: true, playSound: true, volume: 25 }));
  await advanced();
  const audio = document.querySelector('audio')!;
  command('1D1');
  await click(roll());
  await waitFor(() => expect(audio.duration).toBeGreaterThan(0));
  expect(audio.volume).toBe(0.25);
  expect(new URL(audio.src).pathname).toBe('/dice.wav');
  audio.pause();
  audio.currentTime = audio.duration / 2;
  fireEvent.click(button('1D1'));
  expect(audio.currentTime).toBe(0);
  expect(audio.paused).toBe(false);
  audio.pause();
  await click(screen.getByText('高度な設定'));
  await click(screen.getByRole('switch', { name: 'サウンドを再生する' }));
  await click(button('1D1'));
  expect(audio.paused).toBe(true);
  expect(screen.getAllByText('(1D1) ＞ 1')).toHaveLength(3);
});

test('未収録の履歴は選択不可。名前で検索して変更すると同じコマンドの入力可否とヘルプが切り替わる', async () => {
  localStorage.setItem('game-system-list', JSON.stringify([{ id: 'Missing', name: '旧システム' }, 'OldDiceSystem']));
  await advanced();
  command('CC<=60');
  expect(roll().disabled).toBe(true);
  await click(button('DiceBot'));
  expect(screen.getByRole('option', { name: /旧システム/ }).getAttribute('aria-disabled')).toBe('true');
  expect(screen.getByRole('option', { name: /OldDiceSystem/ }).getAttribute('aria-disabled')).toBe('true');
  const search = screen.getByPlaceholderText('ゲームシステムを検索');
  fireEvent.change(search, { target: { value: '存在しない名前XYZ' } });
  expect(screen.getByText('該当するゲームシステムが見つかりませんでした。')).toBeTruthy();
  fireEvent.change(search, { target: { value: '新クトゥルフ神話TRPG' } });
  await click(await screen.findByRole('option', { name: '新クトゥルフ神話TRPG' }));
  await waitFor(() => expect(roll().disabled).toBe(false));
  expect(input().value).toBe('CC<=60');
  await click(roll());
  expect(screen.getByText(/^\(1D100<=60\).*＞/)).toBeTruthy();
  expect(screen.getByText('「新クトゥルフ神話TRPG」の使い方')).toBeTruthy();
  await click(screen.getByRole('tab', { name: 'シンプル' }));
  await click(screen.getByRole('tab', { name: 'アドバンスド' }));
  expect(await screen.findByText(/^\(1D100<=60\).*＞/)).toBeTruthy();
});

test('ゲームシステムの検索では、日本語の変換を確定するEnterで選択せず、確定後のEnterで先頭の候補を選ぶ', async () => {
  await advanced();
  await click(button('DiceBot'));
  const search = screen.getByRole('combobox', { name: 'ゲームシステムを検索' });
  fireEvent.keyDown(search, { key: 'Enter', isComposing: true });
  fireEvent.keyDown(search, { key: 'Enter', keyCode: 229 });
  expect(screen.getByRole('listbox')).toBeTruthy();
  fireEvent.change(search, { target: { value: '存在しない名前XYZ' } });
  await act(async () => userEvent.keyboard('{Enter}'));
  fireEvent.change(search, { target: { value: '新クトゥルフ' } });
  await act(async () => userEvent.keyboard('{Enter}'));
  await waitFor(() => expect(button('新クトゥルフ神話TRPG').getAttribute('aria-busy')).toBe('false'));
  expect(screen.queryByRole('listbox')).toBeNull();
});

test('ゲームシステムの検索では、選べる候補だけをキーで移動して両端で止まり、検索語を変えると先頭に戻る', async () => {
  const systems = ['DiceBot', { id: 'Missing', name: '旧システム' }, 'Cthulhu7th'];
  localStorage.setItem('game-system-list', JSON.stringify(systems));
  await advanced();
  await click(button('DiceBot'));
  const last = screen.getAllByRole('option').at(-1)!.textContent;
  for (const [key, name] of [
    ['{ArrowUp}', 'DiceBot'],
    ['{End}', last],
    ['{ArrowDown}', last],
    ['{Home}', 'DiceBot'],
    ['{ArrowDown}', '新クトゥルフ神話TRPG'],
    ['D{Backspace}', 'DiceBot'],
    ['{ArrowDown}', '新クトゥルフ神話TRPG'],
  ] as const) {
    await act(async () => userEvent.keyboard(key));
    expect(screen.getByRole('option', { selected: true }).textContent).toBe(name);
  }
  await act(async () => userEvent.keyboard('{Enter}'));
  await waitFor(() => expect(button('新クトゥルフ神話TRPG').getAttribute('aria-busy')).toBe('false'));
});

test('エンジンの読込中・読込失敗では操作を止め、選択を変えると復旧する', async () => {
  const store = createStore();
  await advanced(store);
  act(() => {
    store.set(systemIdAtom, 'Missing');
  });
  await waitFor(() => expect(store.get(gameSystemAtom).status).toBe('error'));
  expect(screen.getByRole('alert').textContent).toContain('ゲームシステムを読み込めませんでした');
  expect(roll().disabled).toBe(true);
  expect(button('再試行')).toBeTruthy();
  await click(screen.getByRole('button', { name: 'ゲームシステムを選択' }));
  await click(await screen.findByRole('option', { name: 'DiceBot' }));
  command('1d6');
  await waitFor(() => expect(roll().disabled).toBe(false));
});

test('旧設定を読み、音量をキーボードで調整し、タブを再表示しても設定を維持する', async () => {
  localStorage.setItem(
    'dice-advanced-settings',
    JSON.stringify({ showHelp: true, playSound: false, volume: 25, bcdiceApiEndpoint: 'old' }),
  );
  await advanced();
  await click(screen.getByText('高度な設定'));
  await click(screen.getByRole('switch', { name: 'ヘルプを表示する' }));
  expect(screen.queryByText('「DiceBot」の使い方')).toBeNull();
  await click(screen.getByRole('switch', { name: 'サウンドを再生する' }));
  const volume = screen.getByRole<HTMLInputElement>('slider', { name: '音量' });
  expect(volume.value).toBe('25');
  act(() => volume.focus());
  await act(async () => userEvent.keyboard('{ArrowRight}'));
  expect(JSON.parse(localStorage.getItem('dice-advanced-settings')!)).toEqual({
    showHelp: false,
    playSound: true,
    volume: 26,
  });
  await click(screen.getByRole('tab', { name: 'シンプル' }));
  await click(screen.getByRole('tab', { name: 'アドバンスド' }));
  await click(await screen.findByText('高度な設定'));
  expect(screen.getByRole<HTMLInputElement>('slider', { name: '音量' }).value).toBe('26');
  within(screen.getByRole('tabpanel')).getByRole('switch', { name: 'ヘルプを表示する', checked: false });
});

test('BCDice の同梱エンジンと翻訳をブラウザで動的に読み込み、専用コマンドを実行する', async () => {
  const diceBot = await loadGameSystem('DiceBot');
  expect(diceBot.eval('1D1')?.text).toBe('(1D1) ＞ 1');
  const engine = await loadGameSystem('Cthulhu7th');
  expect(engine.eval('CC<=60')?.text).toContain('(1D100<=60)');
});

test('別タブから届いた旧履歴は読み取りで書き換えず、先頭をお気に入りにすると元の101件目まで残す', async () => {
  const key = 'quick-input-items';
  await advanced();
  const other = document.createElement('iframe');
  document.body.appendChild(other);
  try {
    const favorite = { command: '1D8', isFavorite: true };
    const history = Array.from({ length: 105 }, (_, i) => ({ command: '1D1+' + (i + 1), isFavorite: false }));
    const raw = JSON.stringify([favorite, ...history]);
    other.contentWindow!.localStorage.setItem(key, raw);
    await screen.findByRole('button', { name: '1D1+100' });
    expect(screen.queryByRole('button', { name: '1D1+101' })).toBeNull();
    expect(localStorage.getItem(key)).toBe(raw);
    await click(button('1D1+1をお気に入りに登録'));
    expect(JSON.parse(other.contentWindow!.localStorage.getItem(key)!)).toEqual([
      { ...history[0], isFavorite: true },
      favorite,
      ...history.slice(1, 101),
    ]);
    expect(button('1D1+101')).toBeTruthy();
  } finally {
    other.remove();
  }
});

test.each([false, true])(
  '保存領域が満杯でも、元の履歴を壊さずに結果を表示し、次のロールで保存を再開する (お気に入りに登録 %s)',
  async (favorite) => {
    const key = 'quick-input-items';
    const before = '[]';
    localStorage.setItem(key, before);
    await advanced();
    const free = fillStorage(localStorage);
    command('1D1');
    fireEvent.click(roll());
    await expectNotice('この端末に変更を保存できませんでした');
    expect(screen.getByText('(1D1) ＞ 1')).toBeTruthy();
    expect(button('1D1')).toBeTruthy();
    if (favorite) {
      fireEvent.click(button('1D1をお気に入りに登録'));
      await expectNotice('この端末に変更を保存できませんでした');
    }
    const favoriteAction = favorite ? '1D1をお気に入りから削除' : '1D1をお気に入りに登録';
    expect(button(favoriteAction)).toBeTruthy();
    expect(localStorage.getItem(key)).toBe(before);
    free();
    await click(screen.getByRole('tab', { name: 'シンプル' }));
    await click(screen.getByRole('tab', { name: 'アドバンスド' }));
    expect(await screen.findByRole('button', { name: favoriteAction })).toBeTruthy();
    command('2D1');
    fireEvent.click(roll());
    const first = { command: '1D1', isFavorite: favorite };
    const second = { command: '2D1', isFavorite: false };
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(favorite ? [first, second] : [second, first]);
  },
);

test('100回を超えても両方の出力に全履歴を新しい順で表示し、再読み込み時はクイック入力だけを引き継ぐ', async () => {
  const store = createStore();
  const wrapper = ({ children }: { children: React.ReactNode }) => <Provider store={store}>{children}</Provider>;
  const { result } = renderHook(() => ({ ...useSimpleDiceRoll(), ...useDiceRoll() }), { wrapper });
  const simple = render(<SimpleDiceOutput />, { wrapper });
  const advanced = render(<DiceOutput />, { wrapper });
  await waitFor(() => expect(store.get(gameSystemAtom).status).toBe('ready'));
  act(() => {
    for (let i = 1; i <= 101; i++) {
      result.current.simpleDiceRoll({ [i + 2]: 1 });
      result.current.diceRoll('1D1+' + i);
    }
  });
  const output = within(advanced.container).getByRole('region', { name: '出力' });
  output.style.cssText = 'height: 120px; overflow-y: auto;';
  output.scrollTop = output.scrollHeight;
  expect(output.scrollTop).toBeGreaterThan(0);
  act(() => result.current.simpleDiceRoll({ 104: 1 }));
  expect(output.scrollTop).toBeGreaterThan(0);
  act(() => {
    result.current.diceRoll('1D1+102');
  });
  expect(output.scrollTop).toBe(0);
  act(() => result.current.simpleDiceRoll({ 2: 2, 6: 1 }));
  const simpleRows = within(simple.container).getAllByText(/ => /);
  expect(simpleRows).toHaveLength(103);
  expect(simpleRows.at(-1)?.textContent).toMatch(/^1D3 =>/);
  expect(simpleRows[1]!.textContent).toMatch(/^1D104 =>/);
  const dice = simple.container.querySelectorAll<HTMLElement>('figure > :not(:last-child)');
  const [a, b, c] = Array.from(dice, (die) => Number(die.textContent)) as [number, number, number];
  expect(simpleRows[0]!.textContent).toBe(`2D2 + 1D6 => ${a + b}[${a}, ${b}] + ${c}[${c}] => ${a + b + c}`);
  const advancedRows = within(advanced.container).getAllByText(/^\(1D1\+.* ＞/);
  expect(advancedRows).toHaveLength(102);
  expect(advancedRows[0]!.textContent).toMatch(/^\(1D1\+102\)/);
  expect(advancedRows.at(-1)?.textContent).toMatch(/^\(1D1\+1\)/);
  cleanup();
  await mount();
  expect(screen.getByText('ここに結果が表示されます')).toBeTruthy();
  await click(screen.getByRole('tab', { name: 'アドバンスド' }));
  await screen.findByRole('button', { name: '1D1+102' });
  expect(screen.queryByRole('button', { name: '1D1+2' })).toBeNull();
  expect(screen.queryByText(/^\(1D1\+.* ＞/)).toBeNull();
});

test('設定を開いたまま別タブで変更すると音量も追随し、その続きから操作できる', async () => {
  await advanced();
  await click(screen.getByText('高度な設定'));
  const volume = screen.getByRole<HTMLInputElement>('slider', { name: '音量' });
  const other = document.createElement('iframe');
  document.body.appendChild(other);
  try {
    other.contentWindow!.localStorage.setItem(
      'dice-advanced-settings',
      JSON.stringify({ showHelp: false, playSound: true, volume: 89 }),
    );
    await screen.findByRole('switch', { name: 'ヘルプを表示する', checked: false });
    expect(volume.value).toBe('89');
    act(() => volume.focus());
    await act(async () => userEvent.keyboard('{ArrowRight}'));
    expect(JSON.parse(localStorage.getItem('dice-advanced-settings')!)).toEqual({
      showHelp: false,
      playSound: true,
      volume: 90,
    });
  } finally {
    other.remove();
  }
});

test('過去に登録したコマンドをクイック入力して失敗したら、入力中の式を変えず失敗理由を通知する', async () => {
  const saved = JSON.stringify([{ command: 'C(1/0)', isFavorite: true }]);
  localStorage.setItem('quick-input-items', saved);
  const store = createStore();
  await advanced(store);
  command('1d6+2d6');
  await click(button('C(1/0)'));
  await expectNotice('ゼロ除算が発生したため計算できませんでした');
  expect(input().value).toBe('1d6+2d6');
  expect(input().getAttribute('aria-invalid')).toBe('false');
  expect(localStorage.getItem('quick-input-items')).toBe(saved);
  expect(store.get(diceLogsAtom)).toEqual([]);
});

test('出目を伴わない計算は無音で入力を消し、出力とクイック入力には残す', async () => {
  localStorage.setItem('dice-advanced-settings', JSON.stringify({ showHelp: true, playSound: true, volume: 15 }));
  const store = createStore();
  await advanced(store);
  const audio = document.querySelector('audio')!;
  const started: number[] = [];
  audio.addEventListener('play', () => started.push(audio.volume));
  const history = localStorage.getItem('quick-input-items');
  for (const [value, message] of [
    ['C(1/0)', 'ゼロ除算が発生したため計算できませんでした'],
    ['x101 1D6', '繰り返し回数は1以上、100以下としてください'],
  ] as const) {
    command(value);
    await click(roll());
    expect(input().value).toBe(value);
    expect(screen.getByRole('alert').textContent).toBe(message);
    expect(screen.queryByLabelText('通知を閉じる')).toBeNull();
    expect(store.get(diceLogsAtom)).toEqual([]);
    expect(localStorage.getItem('quick-input-items')).toBe(history);
    expect(started).toHaveLength(0);
    expect(audio.paused).toBe(true);
  }
  command('C(1+2)');
  await click(roll());
  expect(input().value).toBe('');
  expect(button('C(1+2)')).toBeTruthy();
  expect(screen.getByText('c(1+2) ＞ 3')).toBeTruthy();
  await click(button('C(1+2)'));
  expect(screen.getAllByText('c(1+2) ＞ 3')).toHaveLength(2);
  expect(started).toHaveLength(0);
  expect(audio.paused).toBe(true);
  command('1D1');
  await click(roll());
  await waitFor(() => expect(started).toEqual([0.15]));
});
