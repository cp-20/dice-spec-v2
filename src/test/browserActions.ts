import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { userEvent } from 'vitest/browser';

export const click = (element: Element) => act(async () => userEvent.click(element));

export const expectNotice = async (text: string | RegExp) => {
  await screen.findAllByText(text);
  await waitFor(() =>
    expect(document.querySelector('[role="status"][aria-live="assertive"]')?.textContent).toMatch(text),
  );
  fireEvent.click(screen.getByLabelText('通知を閉じる'));
};

export const selectOption = async (trigger: HTMLElement, name: string | RegExp) => {
  await click(trigger);
  await click(await screen.findByRole('option', { name }));
};
