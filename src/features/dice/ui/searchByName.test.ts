import { gameSystems } from '@/shared/lib/bcdice/loader';

import { searchByName } from './searchByName';

const search = (query: string) => searchByName(gameSystems, query).map(({ name }) => name);

test.each([
  ['略称', 'ソドワ', 'ソード・ワールド2.5'],
  ['空白で区切った語', 'ソード 2.5', 'ソード・ワールド2.5'],
  ['全角の英字', 'ｄｉｃｅｂｏｔ', 'DiceBot'],
  ['小文字', 'dicebot', 'DiceBot'],
])('%sで目的のゲームシステムが見つかる', (_, query, name) => {
  expect(search(query)).toContain(name);
});

test('検索語をそのまま含む名前、先頭に近い名前から並べる', () => {
  const names = ['ソード・ワールド2.5', '新ソドワ', 'ソドワ'].map((name) => ({ name }));
  expect(searchByName(names, 'ソドワ').map(({ name }) => name)).toEqual(['ソドワ', '新ソドワ', 'ソード・ワールド2.5']);
});

test('検索語が空なら元の並びで全件を返し、文字の順が違う名前は返さない', () => {
  expect(searchByName(gameSystems, ' ')).toEqual(gameSystems);
  expect(search('ワソド')).not.toContain('ソード・ワールド2.5');
});
