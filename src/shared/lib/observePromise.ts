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
