const dom = ['src/**/*.test.tsx', 'src/**/*.dom.test.ts'];
const isolated = ['src/**/*.isolated.test.ts'];
const isolatedDom = ['src/**/*.isolated.test.tsx'];
const emulator = ['src/**/*.emulator.test.{ts,tsx}'];
const browser = ['src/**/*.browser.test.{ts,tsx}'];
const browserIntegration = ['src/**/*.browser.emulator.test.{ts,tsx}'];

export const suites = {
  app: { name: 'app', include: ['src/**/*.test.ts'], exclude: [...dom, ...isolated, ...emulator, ...browser] },
  isolated: { name: 'app-isolated', include: isolated },
  dom: { name: 'dom', include: dom, exclude: [...emulator, ...browser, ...isolatedDom] },
  isolatedDom: { name: 'dom-isolated', include: isolatedDom },
  scripts: { name: 'scripts', include: ['scripts/*.test.mjs'] },
  browser: { name: 'browser', include: browser },
  browserIntegration: { name: 'browser-integration', include: browserIntegration },
  integration: { name: 'integration', include: emulator, exclude: browserIntegration },
  maintenance: { name: 'maintenance-integration', include: ['scripts/*.emulator.test.ts'] },
  rules: { name: 'firebase-rules', include: ['firebase/*.rules.test.ts'] },
};

// 仕様の検索では実行時と同じファイルを選び、ブラウザやアプリのプラグインは起動しない。
export default { test: { projects: Object.values(suites).map((test) => ({ test })) } };
