import { atom, createStore, useAtomValue } from 'jotai';
import type { ReactNode } from 'react';

import type { ToastProps } from './toast';

type Notice = Pick<ToastProps, 'variant' | 'duration'> & {
  title: ReactNode;
  description?: ReactNode;
};

const store = createStore();
const current = atom<(Notice & { id: number; open: boolean }) | null>(null);

export const toast = (notice: Notice) => {
  store.set(current, (previous) => ({ ...notice, id: (previous?.id ?? 0) + 1, open: true }));
};

export const closeToast = (id: number) => {
  store.set(current, (notice) => (notice?.id === id ? { ...notice, open: false } : notice));
};

export const useToast = () => useAtomValue(current, { store });
