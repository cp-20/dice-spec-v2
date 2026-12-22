import { createStore } from 'jotai';

import { activeTabAtom, ALL_SYSTEM_ID, selectedSystemAtom, sortOptionAtom } from './atoms';

test('タブが実際に変わったときだけ絞り込みと並び順を初期化する', () => {
  const store = createStore();
  const filters = () => [store.get(selectedSystemAtom), store.get(sortOptionAtom)];
  store.set(selectedSystemAtom, 'CoC7th');
  store.set(sortOptionAtom, 'deviationScoreDesc');
  for (const tab of ['mine', '', 'unknown']) {
    store.set(activeTabAtom, tab);
    expect(store.get(activeTabAtom)).toBe('mine');
    expect(filters()).toEqual(['CoC7th', 'deviationScoreDesc']);
  }
  store.set(activeTabAtom, 'public');
  expect(filters()).toEqual([ALL_SYSTEM_ID, 'newest']);
  store.set(sortOptionAtom, 'oldest');
  store.set(activeTabAtom, 'mine');
  expect(filters()).toEqual([ALL_SYSTEM_ID, 'newest']);
});
