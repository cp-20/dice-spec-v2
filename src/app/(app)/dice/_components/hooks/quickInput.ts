import { atom } from 'jotai';
import * as v from 'valibot';

import { atomWithLocalStorage } from '@/shared/lib/atomWithLocalStorage';
import { formatDiceCommand } from '@/shared/lib/formatDiceCommand';
import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';

const itemSchema = v.object({ command: v.string(), isFavorite: v.boolean() });
type QuickInputItem = v.InferOutput<typeof itemSchema>;

const initialItems = [
  { command: '1d6', isFavorite: true },
  { command: '1d100', isFavorite: true },
];
const historyLimit = 100;

// 保存順を保ち、重複したコマンドはお気に入りを優先する。入力された表記は変更しない。
const organize = (items: QuickInputItem[]) => {
  const favorites = new Set<string>();
  const history = new Set<string>();
  for (const { command, isFavorite } of items) {
    if (isFavorite) favorites.add(command);
    else history.add(command);
  }
  for (const command of favorites) history.delete(command);
  return [
    ...Array.from(favorites, (command) => ({ command, isFavorite: true })),
    ...Array.from(history)
      .slice(0, historyLimit)
      .map((command) => ({ command, isFavorite: false })),
  ];
};

const quickInputAtom = atomWithLocalStorage(
  'quick-input-items',
  initialItems,
  v.pipe(
    v.array(v.unknown()),
    v.transform((rows) => rows.filter((row) => v.is(itemSchema, row))),
  ),
);

// 最初の操作がお気に入り登録なら、空いた履歴の枠に旧データの101件目を繰り上げる。
export const quickInputItemsAtom = atom((get) => organize(get(quickInputAtom)));

export const addQuickInputAtom = atom(null, (_get, set, command: string) => {
  set(quickInputAtom, (previous) => organize([{ command, isFavorite: false }, ...previous]));
});

export const toggleFavoriteAtom = atom(null, (get, set, command: string) => {
  const previous = get(quickInputAtom);
  const isFavorite = !previous.some((item) => item.command === command && item.isFavorite);
  sendGoogleAnalyticsEvent(isFavorite ? 'favoriteCommand' : 'unfavoriteCommand', formatDiceCommand(command));
  set(quickInputAtom, organize([{ command, isFavorite }, ...previous.filter((item) => item.command !== command)]));
});
