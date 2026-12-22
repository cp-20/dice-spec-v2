'use client';

import { useEffect } from 'react';

export const ServiceWorkerRegistration = () => {
  // oxlint-disable-next-line dice/no-effect -- アプリの初回表示後にブラウザへService Workerを登録する。
  useEffect(() => {
    /* v8 ignore if -- @preserve 本番ビルドの登録とオフラインでの再読み込みはe2e/offline.e2e.tsで検証する。 */
    if (process.env.NODE_ENV === 'production') {
      // 登録を拒む設定のブラウザでも、オフラインで使えないだけなので報告しない。
      void navigator.serviceWorker?.register('/sw.js').catch(() => {});
    }
  }, []);

  return null;
};
