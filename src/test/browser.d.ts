import 'vitest/browser';

declare module 'vitest/browser' {
  interface BrowserCommands {
    selectThenRemoveLog(): Promise<void>;
    blockScript(
      feature: 'auth' | 'zip' | 'analytics' | 'chart' | 'profile' | 'cthulhu' | 'sentry',
      blocked: boolean,
    ): Promise<void>;
    setReducedMotion(reduced: boolean): Promise<void>;
    blockSocialNavigation(): Promise<void>;
    blockCustomerCreation(blocked: boolean): Promise<void>;
    blockStorage(
      method: 'GET' | 'POST' | 'PATCH' | 'DELETE' | '*' | null,
      scope?: 'analysis-og-images' | 'analysis-records',
    ): Promise<void>;
    holdRequests(
      method: 'POST' | 'PATCH' | 'DELETE',
      path: ':batchGet' | 'analysis-records%2F' | 'analysis-og-images%2F' | 'avatars%2F',
    ): Promise<void>;
    countHeldRequests(): Promise<number>;
    releaseRequests(): Promise<void>;
    takeShareIntent(): Promise<string | undefined>;
    observeDialogs(): Promise<void>;
    answerDialog(accept: boolean): Promise<void>;
    checkDialogs(): Promise<void>;
    takeDialog(): Promise<string | undefined>;
    restrictAuthNetwork(loadSdk: boolean): Promise<void>;
    useAuthPopup(email?: string): Promise<void>;
    allowClipboard(allow: boolean): Promise<void>;
  }
}
