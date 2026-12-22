import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Page } from '@playwright/test';
import type { BrowserCommands } from 'vitest/browser';
import type { BrowserCommand } from 'vitest/node';

import config from '../../firebase/firebase-integration.json' with { type: 'json' };

type Commands = {
  [K in keyof BrowserCommands]?: BrowserCommand<
    Parameters<BrowserCommands[K]>,
    Awaited<ReturnType<BrowserCommands[K]>>
  >;
};

const dialogs = new WeakMap<object, { answers: boolean[]; messages: string[] }>();
const shareIntents = new WeakMap<object, string[]>();
const heldRequests = new WeakMap<object, { count: number; release: () => void }>();
const { storage } = config.emulators;
const storageUrl = `http://${storage.host}:${storage.port}/v0/b/**`;

// unroute は応答中の要求を待たず、「Route is already handled」の例外で全テストを止めることがある。
const stopRouting = (page: Page) => page.unrouteAll({ behavior: 'wait' });

export const browserCommands = {
  async setReducedMotion({ page }, reduced) {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : null });
  },
  async blockScript({ page }, feature, blocked) {
    const script = {
      auth: /\/src\/features\/account\/ui\/FirebaseAuthWidget\.tsx(?:\?|$)/,
      chart: /\/ExpectResultDistributionChartView\.tsx(?:\?|$)/,
      cthulhu: /\/Cthulhu7th-[\w-]+\.js(?:\?|$)/,
      profile: /\/AuthenticatedProfile\.tsx(?:\?|$)/,
      zip: /\/fflate\.js(?:\?|$)/,
      analytics: /^https:\/\/www\.googletagmanager\.com\//,
      sentry: /\/@sentry_nextjs\.js(?:\?|$)/,
    }[feature];
    if (blocked) await page.route(script, (route) => route.abort('internetdisconnected'));
    else await stopRouting(page);
  },
  async selectThenRemoveLog({ iframe }) {
    const directory = await mkdtemp(join(tmpdir(), 'dice-spec-log-'));
    try {
      const path = join(directory, 'log.html');
      await writeFile(path, 'log');
      await iframe.locator('#file-to-remove').setInputFiles(path);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  },
} satisfies Commands;

export const integrationCommands = (authUrl: string) =>
  ({
    ...browserCommands,
    async blockCustomerCreation({ page }, blocked) {
      const endpoint = '**/api/stripe/create-customer';
      if (blocked) await page.route(endpoint, (route) => route.abort('connectionfailed'));
      else await stopRouting(page);
    },
    // Firestoreは接続したまま、対象のファイル操作だけをブラウザの通信層で切断する。
    async blockStorage({ page }, method, scope) {
      if (method === null) return stopRouting(page);
      await page.route(storageUrl, (route) => {
        const request = route.request();
        const match =
          (method === '*' || request.method() === method) &&
          (!scope || decodeURIComponent(request.url()).includes(scope + '/'));
        return match ? route.abort('connectionfailed') : route.continue();
      });
    },
    async holdRequests({ page }, method, path) {
      const { promise: released, resolve: release } = Promise.withResolvers<void>();
      const held = { count: 0, release };
      heldRequests.set(page, held);
      await page.route(new RegExp(path), async (route) => {
        if (route.request().method() === method) {
          held.count++;
          await released;
        }
        await route.continue();
      });
    },
    async countHeldRequests({ page }) {
      return heldRequests.get(page)?.count ?? 0;
    },
    async releaseRequests({ page }) {
      heldRequests.get(page)?.release();
      await stopRouting(page);
    },
    // ブラウザが開こうとした実際の投稿 URL だけを検査する。外部への通信は送信前に中断する。
    async blockSocialNavigation({ context }) {
      if (shareIntents.has(context)) return;
      const urls: string[] = [];
      shareIntents.set(context, urls);
      await context.route(/^https:\/\/(?:twitter\.com|bsky\.app)\/intent\//, async (route) => {
        urls.push(route.request().url());
        await route.abort('blockedbyclient');
      });
    },
    async takeShareIntent({ context }) {
      return shareIntents.get(context)?.shift();
    },
    async observeDialogs({ page }) {
      if (!dialogs.has(page)) {
        const dialogsForPage = { answers: [] as boolean[], messages: [] as string[] };
        dialogs.set(page, dialogsForPage);
        page.on('dialog', async (dialog) => {
          dialogsForPage.messages.push(dialog.message());
          if (dialogsForPage.answers.shift()) await dialog.accept();
          else await dialog.dismiss();
        });
      }
    },
    async answerDialog({ page }, accept: boolean) {
      const queue = dialogs.get(page);
      if (!queue) throw new Error('ダイアログの監視を開始してください');
      queue.answers.push(accept);
    },
    async takeDialog({ page }) {
      return dialogs.get(page)?.messages.shift();
    },
    async checkDialogs({ page }) {
      const queue = dialogs.get(page);
      if (!queue) return;
      const pending = queue.answers.splice(0);
      const messages = queue.messages.splice(0);
      if (pending.length || messages.length)
        throw new Error(
          `未処理のダイアログあり (未使用の回答 ${pending.length}件、未検証の表示 ${messages.join(', ')})`,
        );
    },
    async restrictAuthNetwork({ context }, loadSdk: boolean) {
      // 認証先はEmulatorだけに限定する。Firebaseのポップアップに必要なgapiのSDK本体は読み込む。
      await context.route(/^https?:\/\/(?!127\.0\.0\.1:|localhost:)/, (route) => {
        const req = route.request();
        return loadSdk && req.resourceType() === 'script' && new URL(req.url()).origin === 'https://apis.google.com'
          ? route.continue()
          : route.abort('blockedbyclient');
      });
    },
    async useAuthPopup({ iframe, page }, email?: string) {
      // 既存の別タブを操作せず、SDKの初期化を経てこのクリックで開いた認証画面だけを待つ。
      const [popup] = await Promise.all([
        page.waitForEvent('popup', {
          predicate: (tab) => tab.url().startsWith(authUrl + '/emulator/auth/handler?'),
        }),
        iframe.getByRole('button', { name: 'Google でログイン' }).click(),
      ]);
      try {
        const addAccount = popup.locator('#add-account-button');
        await addAccount.waitFor({ state: 'visible' });
        if (!email) return;
        await addAccount.click();
        await popup.locator('#email-input').fill(email);
        await popup.locator('#display-name-input').fill('探索者');
        await Promise.all([popup.waitForEvent('close'), popup.locator('#sign-in').click()]);
      } finally {
        if (!popup.isClosed()) await popup.close();
      }
    },
    async allowClipboard({ context }, allow: boolean) {
      await context.clearPermissions();
      await context.grantPermissions(allow ? ['clipboard-read', 'clipboard-write'] : []);
    },
  }) satisfies Commands;
