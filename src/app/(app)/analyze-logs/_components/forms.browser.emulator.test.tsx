import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { GameSystemSelect } from '@/app/(app)/analyze-logs/_components/GameSystemSelect';
import { systemNames } from '@/features/log-analysis/model';
import { FeedbackForm } from '@/shared/components/elements/FeedbackForm';
import { GameSystemRequestForm } from '@/shared/components/elements/GameSystemRequestForm';
import { FeedbackDialog } from '@/shared/components/Layout/FeedbackDialog';
import { clientEnv } from '@/shared/lib/env';
import { click, expectNotice } from '@/test/browserActions';
import { BrowserApp } from '@/test/BrowserApp';

const webhook = (method: string) => fetch(clientEnv.discordWebhookUrl, { method });
const messages = async () => await (await webhook('GET')).json();
const submit = () => screen.getByRole<HTMLButtonElement>('button', { name: '送信' });
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByRole('textbox', { name: label }), { target: { value } });
const attach = () => {
  const files = new DataTransfer();
  files.items.add(new File(['<p>ログ</p>'], '選択したログ.html', { type: 'text/html' }));
  const input = screen.getByLabelText<HTMLInputElement>('ログファイル (任意)');
  input.files = files.files;
  fireEvent.change(input);
};
beforeEach(async () => {
  if (!(await webhook('PUT')).ok) throw new Error('Webhookの初期化に失敗しました');
});
afterEach(async () => {
  cleanup();
  await webhook('DELETE');
});

test('埋め込みフォームは表示時にフォーカスを奪わず、空白だけの送信を防いで成功後だけ入力を消す', async () => {
  const focused = document.activeElement;
  render(
    <BrowserApp>
      <FeedbackForm />
    </BrowserApp>,
  );
  expect(document.activeElement).toBe(focused);
  fill('フィードバック', '   ');
  expect(submit().disabled).toBe(true);
  fireEvent.submit(submit().form!);
  fill('フィードバック', ' 読みやすいです ');
  fireEvent.click(submit());
  expect(submit().disabled).toBe(true);
  expect(screen.getByLabelText<HTMLInputElement>('名前 (任意)').disabled).toBe(true);
  expect(screen.getByLabelText<HTMLTextAreaElement>('フィードバック').disabled).toBe(true);
  fireEvent.submit(submit().form!);
  await expectNotice('フィードバックを送信しました！');
  expect(await messages()).toEqual([
    {
      payload: {
        content: 'フィードバックが届きました',
        embeds: [
          {
            title: 'フィードバック',
            description: '読みやすいです',
            fields: [{ name: '名前', value: '未入力' }],
          },
        ],
      },
      attachment: null,
    },
  ]);
  expect(screen.getByLabelText<HTMLTextAreaElement>('フィードバック').value).toBe('');
});

test('フィードバックの送信先が削除されたら内容を残し、再送信できたときだけダイアログを閉じる', async () => {
  render(
    <BrowserApp>
      <FeedbackDialog />
    </BrowserApp>,
  );
  fill('名前 (任意)', ' 海 ');
  fill('フィードバック', '再送信');
  await webhook('DELETE');
  await click(submit());
  await expectNotice('フィードバックの送信に失敗しました');
  expect(screen.getByDisplayValue('再送信')).toBeTruthy();
  await webhook('PUT');
  await click(submit());
  await expectNotice('フィードバックを送信しました！');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(await messages()).toMatchObject([
    { payload: { embeds: [{ description: '再送信', fields: [{ value: '海' }] }] } },
  ]);
});

test('本文とダイアログにあるフィードバックのラベルはそれぞれ同じフォームの入力欄を指す', () => {
  render(
    <BrowserApp>
      <FeedbackForm />
      <FeedbackDialog />
    </BrowserApp>,
  );
  const dialog = within(screen.getByRole('dialog'));
  for (const name of ['名前 (任意)', 'フィードバック']) {
    const field = dialog.getByRole<HTMLInputElement>('textbox', { name });
    expect(field.labels?.[0]?.control).toBe(field);
  }
});

test('送信したフィードバックを閉じて書き始めた次の入力は、前の送信完了で消えない', async () => {
  render(
    <BrowserApp>
      <FeedbackDialog />
    </BrowserApp>,
  );
  fill('フィードバック', '送信する内容');
  fireEvent.click(submit());
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape', code: 'Escape' });
  fireEvent.click(screen.getByRole('button', { name: 'フィードバック' }));
  fill('フィードバック', '次の入力');
  await expectNotice('フィードバックを送信しました！');
  expect(screen.getByDisplayValue('次の入力')).toBeTruthy();
  expect(await messages()).toMatchObject([{ payload: { embeds: [{ description: '送信する内容' }] } }]);
});

test('対応済みのシステムを案内し、入力した名前と選択したHTMLだけを1回送信する', async () => {
  render(
    <BrowserApp>
      <GameSystemRequestForm />
    </BrowserApp>,
  );
  for (const name of [...Object.values(systemNames), 'CoC7th', 'SW2.5']) {
    fill('ゲームシステム名', name);
    expect(screen.getByText('このゲームシステムは今すぐ使えます')).toBeTruthy();
  }
  fill('ゲームシステム名', '  ');
  expect(submit().disabled).toBe(true);
  fireEvent.submit(submit().form!);
  fill('ゲームシステム名', ' 夜の町 ');
  expect(screen.queryByText('このゲームシステムは今すぐ使えます')).toBeNull();
  attach();
  fireEvent.click(submit());
  expect(submit().disabled).toBe(true);
  expect(screen.getByLabelText<HTMLInputElement>('ゲームシステム名').disabled).toBe(true);
  expect(screen.getByLabelText<HTMLInputElement>('ログファイル (任意)').disabled).toBe(true);
  fireEvent.submit(submit().form!);
  await expectNotice('リクエストを送信しました！');
  expect(await messages()).toEqual([
    {
      payload: {
        content: '他ゲームシステム対応リクエストが届きました (ログ分析)',
        embeds: [
          {
            title: 'ログ分析: 他ゲームシステム対応リクエスト',
            fields: [{ name: 'ゲームシステム名', value: '夜の町' }],
          },
        ],
      },
      attachment: { name: '選択したログ.html', contentType: 'text/html', body: '<p>ログ</p>' },
    },
  ]);
  expect(screen.getByLabelText<HTMLInputElement>('ログファイル (任意)').files).toHaveLength(0);
});

test('リクエストが拒否されたら選択中のログと入力を残し、再送成功後にだけ消す', async () => {
  render(
    <BrowserApp>
      <GameSystemRequestForm />
    </BrowserApp>,
  );
  const input = screen.getByLabelText<HTMLInputElement>('ログファイル (任意)');
  fill('ゲームシステム名', '再送する卓');
  attach();
  await webhook('DELETE');
  await click(submit());
  await expectNotice('リクエストの送信に失敗しました');
  expect(screen.getByDisplayValue('再送する卓')).toBeTruthy();
  expect(input.files?.[0]?.name).toBe('選択したログ.html');
  expect(input.disabled).toBe(false);
  await webhook('PUT');
  await click(submit());
  await expectNotice('リクエストを送信しました！');
  expect(await messages()).toMatchObject([
    {
      attachment: { name: '選択したログ.html', body: '<p>ログ</p>' },
      payload: { embeds: [{ fields: [{ value: '再送する卓' }] }] },
    },
  ]);
  expect(input.files).toHaveLength(0);
  expect(screen.getByLabelText<HTMLInputElement>('ゲームシステム名').value).toBe('');
});

test('前のリクエストの送信完了時に、開き直したダイアログの入力を消さない', async () => {
  render(
    <BrowserApp>
      <GameSystemSelect />
    </BrowserApp>,
  );
  const open = () => {
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'ゲームシステムを選択' }), { key: 'Enter' });
    fireEvent.click(screen.getByRole('option', { name: '他ゲームシステム対応をリクエスト' }));
  };
  open();
  fill('ゲームシステム名', '送信する卓');
  fireEvent.click(submit());
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape', code: 'Escape' });
  open();
  fill('ゲームシステム名', '別の卓');
  await expectNotice('リクエストを送信しました！');
  expect(screen.getByDisplayValue('別の卓')).toBeTruthy();
  expect(await messages()).toMatchObject([{ payload: { embeds: [{ fields: [{ value: '送信する卓' }] }] } }]);
});

test('リクエストを取り消した後に再び開いても、見えない添付ファイルを送信しない。失敗時は再送できる', async () => {
  render(
    <BrowserApp>
      <GameSystemSelect />
    </BrowserApp>,
  );
  const open = async () => {
    await click(screen.getByRole('combobox', { name: 'ゲームシステムを選択' }));
    await click(await screen.findByRole('option', { name: '他ゲームシステム対応をリクエスト' }));
    return screen.findByRole('dialog', { name: '他ゲームシステム対応をリクエスト' });
  };
  const dialog = await open();
  attach();
  fireEvent.keyDown(dialog, { key: 'Escape', code: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await open();
  fill('ゲームシステム名', '新しい卓');
  await webhook('DELETE');
  await click(submit());
  await expectNotice('リクエストの送信に失敗しました');
  expect(screen.getByDisplayValue('新しい卓')).toBeTruthy();
  await webhook('PUT');
  await click(submit());
  await expectNotice('リクエストを送信しました！');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(await messages()).toMatchObject([
    { attachment: null, payload: { embeds: [{ fields: [{ value: '新しい卓' }] }] } },
  ]);
});
