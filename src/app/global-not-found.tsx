import type { Metadata } from 'next';

import '@/shared/styles/globals.css';

import { NotFoundContent, notFoundTitle } from './not-found';

export const metadata: Metadata = {
  title: notFoundTitle,
  description: '指定されたページが見つかりません。',
};

export default function GlobalNotFound() {
  return (
    <html lang="ja">
      <body className="font-(family-name:--font-main) text-slate-700">
        <main className="flex min-h-dvh items-center justify-center p-6">
          <NotFoundContent />
        </main>
      </body>
    </html>
  );
}
