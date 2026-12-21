// SDKの読み込み中に対象のユーザーや文書が変わったら、古い購読を開始しない。
export const subscribeAfterLoad = <T>(
  source: Promise<T>,
  subscribe: (source: T) => () => void,
  onError: (error: unknown) => void,
) => {
  let cancelled = false;
  let unsubscribe: (() => void) | undefined;
  void source
    .then((module) => {
      if (!cancelled) unsubscribe = subscribe(module);
    })
    .catch((error) => {
      if (!cancelled) onError(error);
    });
  return () => {
    cancelled = true;
    unsubscribe?.();
  };
};
