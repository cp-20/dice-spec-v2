import { render } from '@testing-library/react';

import { UserAvatar } from './UserAvatar';

test('アカウントの読み込み中は前の画像を隠して表示サイズを保ち、画像のない利用者にはアイコンを表示する', async () => {
  const avatarUrl = '/icon-192.png';
  const { container, rerender } = render(<UserAvatar size={24} avatarUrl={avatarUrl} />);
  const image = container.querySelector('img')!;
  await image.decode();
  expect(image.getAttribute('src')).toBe(avatarUrl);
  const area = () => container.firstElementChild!.getBoundingClientRect();
  expect(area()).toMatchObject({ width: 24, height: 24 });
  rerender(<UserAvatar size={24} avatarUrl={avatarUrl} loading />);
  expect(container.querySelector('img')).toBeNull();
  expect(area()).toMatchObject({ width: 24, height: 24 });
  rerender(<UserAvatar size={24} />);
  expect(container.querySelector('img')).toBeNull();
  expect(container.querySelector('svg')).not.toBeNull();
  expect(area()).toMatchObject({ width: 24, height: 24 });
});
