import { formatDisplayName, normalizeDisplayName } from './displayName';

test('前後だけをトリムし、内部の空白と100文字までのUnicodeコードポイントを保持する', () => {
  expect(normalizeDisplayName(' \n　山田　　太郎\t')).toBe('山田　　太郎');
  expect(normalizeDisplayName('a')).toBe('a');
  const name = '🎲'.repeat(100);
  expect(normalizeDisplayName('  ' + name + '　')).toBe(name);
  expect(normalizeDisplayName(name + 'あ')).toBeNull();
});

test.each(['', ' \t\n', '　', '\u00a0\ufeff'])('空欄 %j は保存できず、読み取り時はユーザーと表示する', (name) => {
  expect(normalizeDisplayName(name)).toBeNull();
  expect(formatDisplayName(name)).toBe('ユーザー');
});

test('既存の長い名前を表示時に切り捨てない', () => {
  const name = 'あ'.repeat(101);
  expect(formatDisplayName(name)).toBe(name);
});
