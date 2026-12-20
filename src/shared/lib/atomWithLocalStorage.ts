import { atomWithStorage, createJSONStorage } from 'jotai/utils';
import * as v from 'valibot';

import { toast } from '@/shared/components/ui/use-toast';

// 初回の読み取りと別タブから届く変更に同じ変換を適用し、書き戻しは利用者が更新したときだけ行う。
export const atomWithLocalStorage = <T>(
  key: string,
  initial: T,
  schema: v.BaseSchema<unknown, T, v.BaseIssue<unknown>>,
) => {
  const storage = createJSONStorage<unknown>();
  let unsaved: { previous: string; value: T } | undefined;
  const decode = (value: unknown) => {
    const parsed = v.safeParse(schema, value);
    return parsed.success ? parsed.output : initial;
  };
  return atomWithStorage<T>(key, initial, {
    getItem: () => {
      const current = storage.getItem(key, initial);
      // 購読を再開したとき、別タブで更新されていなければ保存に失敗した変更を保つ。
      if (unsaved && JSON.stringify(current) === unsaved.previous) return unsaved.value;
      unsaved = undefined;
      return decode(current);
    },
    subscribe:
      storage.subscribe &&
      ((key, notify) =>
        storage.subscribe!(
          key,
          (value) => {
            unsaved = undefined;
            notify(decode(value));
          },
          initial,
        )),
    setItem: (key, value) => {
      try {
        localStorage.setItem(key, JSON.stringify(value));
        unsaved = undefined;
      } catch {
        // 容量不足でもメモリ上の変更や、進行中のロール・共有は取り消さない。
        unsaved = { previous: JSON.stringify(storage.getItem(key, initial)), value };
        toast({
          title: 'この端末に変更を保存できませんでした',
          description: 'ブラウザの空き容量と保存設定を確認してください。',
          variant: 'destructive',
        });
      }
    },
    removeItem: (key) => {
      unsaved = undefined;
      storage.removeItem(key);
    },
  });
};
