import { fireEvent, render, screen, within } from '@testing-library/react';

import { Cthulhu6thOpposedPanel } from './panels/Cthulhu6thOpposedPanel';
import { Cthulhu7thPanel } from './panels/Cthulhu7thPanel';

const probabilities = () => {
  const legend = screen.getByRole('list', { name: '対抗ロールの確率' });
  return within(legend)
    .getAllByRole('listitem')
    .map((item) => item.textContent);
};

test('6版で能動側の能力値を上げると、能動側、受動側の順に勝率を表示する', () => {
  render(<Cthulhu6thOpposedPanel />);
  fireEvent.change(screen.getByLabelText('能動側の能力値'), { target: { value: '12' } });
  expect(probabilities()).toEqual(['能動側 60%', '受動側 40%']);
});

test('7版では両者の勝率の間に引き分けを表示し、引き分けがなくなると省く', () => {
  render(<Cthulhu7thPanel />);
  expect(probabilities()).toEqual(['能動側 50.6%', '引き分け 20%', '受動側 29.4%']);
  fireEvent.change(screen.getByLabelText('能動側の技能値'), { target: { value: '100' } });
  expect(probabilities()).toEqual(['能動側 84.3%', '受動側 15.7%']);
});
