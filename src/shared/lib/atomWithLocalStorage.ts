import { atomWithStorage, createJSONStorage } from 'jotai/utils';
import * as v from 'valibot';

import { toast } from '@/shared/components/ui/use-toast';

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
