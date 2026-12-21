import { render, screen } from '@testing-library/react';

import { RichText } from './RichText';

test('ヘルプの改行と重複するURL、クエリ文字列を保持し、HTMLは文字として表示する', () => {
  const url = 'https://example.test/dice?a=1&b=2#title';
  const { container } = render(
    <RichText text={['説明', url, '<b>リンク</b> ' + url, 'http://localhost:3000/page', ''].join('\r\n')} />,
  );
  expect(container.querySelectorAll('br')).toHaveLength(4);
  expect(container.querySelector('b')).toBeNull();
  expect(container.textContent).toContain('<b>リンク</b>');
  const links = screen.getAllByRole<HTMLAnchorElement>('link');
  expect(links.map((link) => link.href)).toEqual([url, url, 'http://localhost:3000/page']);
  for (const link of links) {
    expect(link.rel).toBe('noopener noreferrer');
    expect(link.target).toBe('_blank');
  }
});
