// 画面や利用者が変わったら前の処理の成功・失敗を通知せず、開始済みの購読も解除する。
export const observePromise = <T>(
  source: Promise<T>,
  onReady: (value: T) => void | (() => void),
  onError: (error: unknown) => void,
) => {
  let cancelled = false;
  let unsubscribe: void | (() => void);
  void source
    .then((value) => {
      if (!cancelled) unsubscribe = onReady(value);
    })
    .catch((error) => {
      if (!cancelled) onError(error);
    });
  return () => {
    cancelled = true;
    unsubscribe?.();
  };
};
