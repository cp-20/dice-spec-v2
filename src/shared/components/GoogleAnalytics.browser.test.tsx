import { render } from '@testing-library/react';
import { commands } from 'vitest/browser';

import { sendGoogleAnalyticsEvent } from '../lib/googleAnalytics';
import { GoogleAnalytics } from './GoogleAnalytics';

test('計測用のスクリプトが遮断されても、初期化前のイベントが残り、再描画しても二重登録しない', async () => {
  await commands.blockScript('analytics', true);
  try {
    sendGoogleAnalyticsEvent('page_open');
    const { rerender } = render(<GoogleAnalytics measurementId="G-TEST" />);
    rerender(<GoogleAnalytics measurementId="G-TEST" />);

    const scripts = document.querySelectorAll<HTMLScriptElement>('script[src*="googletagmanager.com"]');
    expect(scripts).toHaveLength(1);
    expect(scripts[0]!.src).toBe('https://www.googletagmanager.com/gtag/js?id=G-TEST');
    await new Promise((resolve) => scripts[0]!.addEventListener('error', resolve, { once: true }));
    expect(window.dataLayer.map((item) => Array.from(item as IArguments))).toEqual([
      ['event', 'page_open', {}],
      ['js', expect.any(Date)],
      ['config', 'G-TEST'],
    ]);
    expect(window.googleAnalyticsLoaded).toBeUndefined();
  } finally {
    await commands.blockScript('analytics', false);
  }
});
