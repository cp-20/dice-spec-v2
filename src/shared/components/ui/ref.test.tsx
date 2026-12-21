import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import { useForm } from 'react-hook-form';

import { BreadcrumbLink } from './breadcrumb';
import { Button } from './button';
import { FormField } from './form';
import { Input } from './input';

test('パンくずは通常のリンクと子のリンクのどちらでも、同じ場所にフォーカスを移せる', () => {
  const link = createRef<HTMLAnchorElement>();
  const { rerender } = render(
    <BreadcrumbLink href="/blogs" ref={link}>
      記事
    </BreadcrumbLink>,
  );
  expect(link.current).toBe(screen.getByRole('link', { name: '記事' }));
  expect(link.current?.pathname).toBe('/blogs');
  rerender(
    <BreadcrumbLink asChild ref={link}>
      <a href="#dice">ダイス</a>
    </BreadcrumbLink>,
  );
  expect(link.current).toBe(screen.getByRole('link', { name: 'ダイス' }));
  link.current?.focus();
  expect(document.activeElement).toBe(link.current);
});

test('asChildで親と子のrefを同じDOMへ接続し、破棄時にcleanupを呼ぶ', () => {
  const parentRef = createRef<HTMLButtonElement>();
  const childRef = createRef<HTMLButtonElement>();
  const { unmount } = render(
    <Button asChild ref={parentRef}>
      <button
        ref={(element) => {
          childRef.current = element;
          return () => {
            childRef.current = null;
          };
        }}
      >
        実行
      </button>
    </Button>,
  );

  const button = screen.getByRole('button', { name: '実行' });
  expect(parentRef.current).toBe(button);
  expect(childRef.current).toBe(button);
  unmount();
  expect(parentRef.current).toBeNull();
  expect(childRef.current).toBeNull();
});

test('フォームを送信するとエラーのある入力へフォーカスし、修正後に保存できる', async () => {
  const saved = new FormData();
  const TestForm = () => {
    const form = useForm({ defaultValues: { name: '' } });
    return (
      <form onSubmit={form.handleSubmit(({ name }) => saved.set('name', name))}>
        <FormField
          control={form.control}
          name="name"
          rules={{ required: '名前を入力してください' }}
          label="名前"
          render={(field) => <Input {...field} />}
        />
        <Button type="submit">保存</Button>
      </form>
    );
  };
  render(<TestForm />);

  const name = screen.getByRole('textbox', { name: '名前' });
  expect(name.hasAttribute('aria-describedby')).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: '保存' }));
  expect((await screen.findByRole('alert')).textContent).toBe('名前を入力してください');
  expect(name.getAttribute('aria-describedby')).toBe(screen.getByRole('alert').id);
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('textbox', { name: '名前' })));
  expect(saved.has('name')).toBe(false);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'テスト' } });
  fireEvent.click(screen.getByRole('button', { name: '保存' }));
  await waitFor(() => expect(saved.get('name')).toEqual('テスト'));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(name.hasAttribute('aria-describedby')).toBe(false);
});

test('表示している説明とエラーだけを入力の読み上げ先にし、外部の説明も維持する', async () => {
  const Field = ({ hint }: { hint: boolean }) => {
    const form = useForm({ defaultValues: { dice: '' }, mode: 'onChange' });
    return (
      <>
        <p id="external">任意の式</p>
        <FormField
          control={form.control}
          name="dice"
          rules={{ pattern: /^\d+D\d+$/i }}
          label="コマンド"
          description={hint ? '例 2D6' : undefined}
          errorMessage="式を確認してください"
          aria-describedby="external"
          render={(field) => <Input {...field} />}
        />
      </>
    );
  };
  const { rerender } = render(<Field hint />);
  const input = screen.getByRole('textbox', { name: 'コマンド' });
  const descriptions = () =>
    input
      .getAttribute('aria-describedby')
      ?.split(' ')
      .map((id) => document.getElementById(id)?.textContent);
  expect(descriptions()).toEqual(['任意の式', '例 2D6']);
  fireEvent.change(input, { target: { value: '2D6+' } });
  await screen.findByRole('alert');
  expect(descriptions()).toEqual(['任意の式', '例 2D6', '式を確認してください']);
  rerender(<Field hint={false} />);
  expect(descriptions()).toEqual(['任意の式', '式を確認してください']);
  fireEvent.change(input, { target: { value: '2D6' } });
  await waitFor(() => expect(descriptions()).toEqual(['任意の式']));
});

test('同じフォーム内の複数の入力は、それぞれのラベルと説明文に結び付く', () => {
  const Fields = () => {
    const { control } = useForm({ defaultValues: { name: '', memo: '' } });
    return (
      <>
        <FormField
          name="name"
          label="名前"
          description="表示に使う名前"
          control={control}
          render={(field) => <Input {...field} />}
        />
        <FormField
          name="memo"
          label="メモ"
          description="自分用のメモ"
          control={control}
          render={(field) => <Input {...field} />}
        />
      </>
    );
  };
  render(<Fields />);
  const name = screen.getByRole('textbox', { name: '名前', description: '表示に使う名前' });
  const memo = screen.getByRole('textbox', { name: 'メモ', description: '自分用のメモ' });
  expect(name.id).not.toBe(memo.id);
});

test('説明文のないエラーは無効状態だけを伝え、空の読み上げ領域への参照を作らない', async () => {
  const FormWithError = () => {
    const form = useForm({ defaultValues: { name: '' } });
    return (
      <>
        <FormField control={form.control} name="name" label="表示名" render={(field) => <Input {...field} />} />
        <Button type="button" onClick={() => form.setError('name', { type: 'server' })}>
          送信
        </Button>
      </>
    );
  };
  render(<FormWithError />);
  const name = screen.getByRole('textbox', { name: '表示名' });
  fireEvent.click(screen.getByRole('button', { name: '送信' }));
  await waitFor(() => expect(name.getAttribute('aria-invalid')).toBe('true'));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(name.hasAttribute('aria-describedby')).toBe(false);
});
