import { fireEvent, render, screen, within } from '@testing-library/react';

import { Dialog } from '@/shared/components/ui/dialog';
import { analysisResults } from '@/test/analysis';
import { BrowserApp } from '@/test/BrowserApp';
import { setupFirebaseIntegration } from '@/test/firebase';

import { AnalysisShareDialog } from './AnalysisShareDialog';

const firebase = setupFirebaseIntegration();

test('画像の再生成をCSPが拒否したら前の画像を消し、入力を保って投稿を止める', async () => {
  const { unmount } = render(
    <BrowserApp>
      <Dialog open onOpenChange={() => unmount()}>
        <AnalysisShareDialog result={analysisResults()[0]} onClose={() => unmount()} />
      </Dialog>
    </BrowserApp>,
  );
  const dialog = within(screen.getByRole('dialog', { name: '解析結果をシェア' }));
  const post = dialog.getByRole<HTMLButtonElement>('button', { name: /でシェア$/ });
  const destinations = dialog.getByRole<HTMLButtonElement>('button', { name: 'ほかのシェア先' });
  const scenario = dialog.getByLabelText<HTMLInputElement>('シナリオ名 (任意)');
  const preview = await dialog.findByRole<HTMLImageElement>('img', { name: '解析結果シェア画像のプレビュー' });
  await preview.decode();
  expect(post.disabled).toBe(false);

  // CSPはmetaを削除しても解除できないため、Vitestがこのファイル専用に作る文書だけに設定する。
  const blocked = new Promise<SecurityPolicyViolationEvent>((resolve) =>
    document.addEventListener('securitypolicyviolation', resolve, { once: true }),
  );
  const policy = document.createElement('meta');
  policy.httpEquiv = 'Content-Security-Policy';
  policy.content = "img-src 'self'";
  document.head.appendChild(policy);

  fireEvent.change(scenario, { target: { value: '霧の洋館' } });
  expect(post.disabled).toBe(true);
  expect(dialog.queryByRole('img')).toBeNull();
  expect((await dialog.findByRole('alert')).textContent).toContain('画像を生成できませんでした');
  expect(await blocked).toMatchObject({ effectiveDirective: 'img-src', blockedURI: 'data' });
  expect(scenario.value).toBe('霧の洋館');
  expect(document.body.textContent).not.toContain('霧の洋館');
  expect(dialog.queryByRole('img')).toBeNull();
  expect(post.disabled).toBe(true);
  expect(destinations.disabled).toBe(true);
  expect(await firebase.storagePaths('shared-images/analyze-logs')).toEqual([]);
  fireEvent.click(dialog.getByRole('button', { name: '閉じる' }));
  expect(screen.queryByRole('dialog')).toBeNull();
});
