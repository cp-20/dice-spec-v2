import { act, configure, getConfig } from '@testing-library/react';
import { createRoot } from 'react-dom/client';

const defaults = getConfig();
const root = createRoot(document.createElement('div'));

configure({
  // 初回のチャンク取得や Emulator への接続を含めて待ち、条件を満たしたら直ちに進む。
  asyncUtilTimeout: 15_000,
  // 要素が現れても、状態の購読を始める副作用はブラウザが描画するまで動かず、それまでの入力は画面に反映されない。
  // 別の描画を挟み、残りの副作用を済ませてから返す。eventWrapper で行うと、書き込んだ入力値を再描画が消してしまう。
  asyncWrapper: async (wait) => {
    const result: unknown = await defaults.asyncWrapper(wait);
    act(() => root.render(null));
    return result;
  },
});
