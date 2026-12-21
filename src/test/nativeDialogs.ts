// Vitest のテスト用 iframe では標準ダイアログが固定値に差し替えられる。
// 同一オリジンの親から Chromium 本来の実装を復元し、実際のダイアログを Playwright で操作する。
window.confirm = window.parent.confirm.bind(window);
window.alert = window.parent.alert.bind(window);
window.prompt = window.parent.prompt.bind(window);
