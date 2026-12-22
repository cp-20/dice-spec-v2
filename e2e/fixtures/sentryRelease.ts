import { execFileSync } from 'node:child_process';

import { expect, type Page } from '@playwright/test';

const release = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

export const expectSentryRelease = async (page: Page) => {
  expect(await page.evaluate(() => Reflect.get(window, 'SENTRY_RELEASE'))).toEqual({ id: release });
};
