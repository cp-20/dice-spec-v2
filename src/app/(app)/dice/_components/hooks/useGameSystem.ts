import { atom, useAtomValue, useSetAtom } from 'jotai';
import { atomWithRefresh, unwrap } from 'jotai/utils';

import { gameSystemsById, loadGameSystem } from '@/shared/lib/bcdice/loader';
import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';
import { captureClientException } from '@/shared/lib/sentryClient';

import { rememberSystemAtom } from '../gameSystemHistory';

export const systemIdAtom = atom('DiceBot');

// 先行する読み込みの完了で後の選択を上書きしない。読み込み中も入力とシステムの変更は受け付ける。
const engineAtom = unwrap(
  atomWithRefresh((get) =>
    loadGameSystem(get(systemIdAtom)).catch((error: unknown) => {
      captureClientException(error);
      return null;
    }),
  ),
);

export const gameSystemAtom = atom((get) => {
  const system = get(systemIdAtom);
  const engine = get(engineAtom);
  if (engine) return { system, status: 'ready', engine } as const;
  return { system, status: engine === null ? 'error' : 'loading', engine: null } as const;
});

export const selectGameSystemAtom = atom(null, (get, set, system: string) => {
  if (!gameSystemsById.has(system)) return;
  set(rememberSystemAtom, system);
  if (get(systemIdAtom) !== system) set(systemIdAtom, system);
  else if (get(engineAtom) === null) set(engineAtom);
});

export const useGameSystem = () => {
  const selection = useAtomValue(gameSystemAtom);
  const selectSystem = useSetAtom(selectGameSystemAtom);
  const setSystem = (system: string) => {
    sendGoogleAnalyticsEvent('setSystem', system);
    selectSystem(system);
  };
  return { selection, setSystem };
};
