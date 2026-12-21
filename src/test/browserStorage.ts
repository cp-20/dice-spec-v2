// ブラウザのオリジン単位の容量を実際に使い切り、読み取りは保ったまま書き込みを失敗させる。
export function fillStorage(storage: Storage) {
  let i = 0;
  for (let size = 1024 * 1024; size >= 1; size = Math.floor(size / 2)) {
    const value = 'x'.repeat(size);
    try {
      while (i < 100) storage.setItem('capacity-' + i++, value);
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'QuotaExceededError') throw error;
    }
  }
  if (i === 100) throw new Error('ブラウザの保存領域を使い切れませんでした');
  return () => {
    while (i > 0) storage.removeItem('capacity-' + --i);
  };
}
