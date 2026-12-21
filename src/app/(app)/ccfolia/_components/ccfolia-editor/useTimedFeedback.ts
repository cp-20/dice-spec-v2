import { useCallback, useEffect, useState } from 'react';

export const useTimedFeedback = (duration: number, value?: string | number) => {
  const [feedback, setFeedback] = useState<{ value?: string | number } | null>(null);
  // コピー中や完了表示中に内容が変わった場合、以前の表示を復活させない。
  if (feedback && feedback.value !== value) setFeedback(null);

  // oxlint-disable-next-line dice/no-effect -- 完了表示の期限をブラウザのタイマーで管理し、再操作や離脱時に解除する。
  useEffect(() => {
    if (!feedback) return;
    const timeout = setTimeout(() => setFeedback(null), duration);
    return () => clearTimeout(timeout);
  }, [duration, feedback]);

  const show = useCallback(() => setFeedback({ value }), [value]);
  return { visible: feedback !== null, show };
};
