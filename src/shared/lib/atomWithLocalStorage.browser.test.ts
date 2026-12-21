import { createStore } from 'jotai';
import { RESET } from 'jotai/utils';
import * as v from 'valibot';

import { fillStorage } from '@/test/browserStorage';

import { atomWithLocalStorage } from './atomWithLocalStorage';

test('未保存の値が残っても、購読中断中に別の文書で確定した値を優先し、リセット時には端末の項目を消す', () => {
  const key = 'saved-setting';
  const setting = atomWithLocalStorage<string>(key, '未設定', v.string());
  const store = createStore();
  const other = document.createElement('iframe');
  document.body.append(other);
  const subscribe = () => store.sub(setting, () => undefined);
  let unsubscribe = subscribe();
  try {
    store.set(setting, '元の値');
    const free = fillStorage(localStorage);
    try {
      store.set(setting, '未保存'.repeat(100));
      expect(store.get(setting)).toBe('未保存'.repeat(100));
      expect(localStorage.getItem(key)).toBe(JSON.stringify('元の値'));
    } finally {
      free();
    }
    unsubscribe();
    other.contentWindow!.localStorage.setItem(key, JSON.stringify('別の画面で保存'));
    unsubscribe = subscribe();
    expect(store.get(setting)).toBe('別の画面で保存');
    store.set(setting, RESET);
    expect(store.get(setting)).toBe('未設定');
    expect(other.contentWindow!.localStorage.getItem(key)).toBeNull();
  } finally {
    unsubscribe();
    other.remove();
    localStorage.removeItem(key);
  }
});
