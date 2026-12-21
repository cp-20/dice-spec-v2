'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { type ComponentProps, Suspense, useEffect, useEffectEvent, useLayoutEffect, useMemo, useState } from 'react';

import { isInternalPageClick } from '@/shared/lib/navigation';
import { createScrollRestoration } from '@/shared/lib/scrollRestoration';

const START_EVENT = 'dice-spec:navigation-progress-start';

const startNavigationProgress = () => window.dispatchEvent(new Event(START_EVENT));

export type ProgressLinkProps = ComponentProps<typeof Link>;

export const ProgressLink = ({ onClick, onPointerEnter, onFocus, prefetch, ...props }: ProgressLinkProps) => {
  // 常に見えるナビゲーションから別の機能のSDKまで読み込むのを防ぐ。
  const [interested, setInterested] = useState(false);
  return (
    <Link
      {...props}
      prefetch={prefetch === undefined && !interested ? false : prefetch}
      onPointerEnter={(event) => {
        onPointerEnter?.(event);
        setInterested(true);
      }}
      onFocus={(event) => {
        onFocus?.(event);
        setInterested(true);
      }}
      onClick={(event) => {
        onClick?.(event);
        if (isInternalPageClick(event.nativeEvent, event.currentTarget)) startNavigationProgress();
      }}
    />
  );
};

type ProgressStatus = 'idle' | 'starting' | 'running' | 'complete';

const NavigationProgressInner = () => {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const [status, setStatus] = useState<ProgressStatus>('idle');
  const restore = useMemo(() => createScrollRestoration(), []);

  // oxlint-disable-next-line dice/no-effect -- 新しい本文を描画する前にブラウザ履歴ごとのスクロール位置を復元する。
  useLayoutEffect(() => restore(pathname), [pathname, restore]);

  const isNavigating = useEffectEvent(() => status !== 'idle');

  // oxlint-disable-next-line dice/no-effect -- リンクとブラウザ履歴のイベントを購読し、アニメーションの予約を離脱時に解除する。
  useEffect(() => {
    const displayedUrl = location.pathname + location.search;
    let frame: number | undefined;
    let timeout: number | undefined;
    let hideTimeout: number | undefined;

    const clearScheduled = () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
      window.clearTimeout(hideTimeout);
    };
    const complete = () => {
      clearScheduled();
      setStatus('complete');
      hideTimeout = window.setTimeout(() => setStatus('idle'), 200);
    };
    const start = () => {
      clearScheduled();
      setStatus('starting');
      frame = requestAnimationFrame(() => setStatus('running'));
      timeout = window.setTimeout(complete, 10_000);
    };

    const startHistory = () => {
      if (displayedUrl !== location.pathname + location.search) start();
    };
    if (isNavigating()) complete();
    window.addEventListener(START_EVENT, start);
    window.addEventListener('popstate', startHistory);
    return () => {
      clearScheduled();
      window.removeEventListener(START_EVENT, start);
      window.removeEventListener('popstate', startHistory);
    };
  }, [pathname, search]);

  const scale = status === 'complete' ? 1 : status === 'running' ? 0.85 : 0.08;

  return (
    <div
      aria-hidden={status === 'idle'}
      className={`pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px] transition-opacity duration-150 ${status === 'idle' ? 'opacity-0' : 'opacity-100'}`}
    >
      <progress aria-label="ページを読み込み中" className="sr-only" />
      <div
        className="h-full w-full origin-left bg-slate-700 transition-transform motion-reduce:transition-none shadow-[0_0_8px_#334155]"
        style={{
          transform: `scaleX(${scale})`,
          transitionDuration: status === 'running' ? '1s' : status === 'complete' ? '150ms' : '0ms',
          transitionTimingFunction: status === 'running' ? 'cubic-bezier(0.1, 0.5, 0.2, 1)' : 'ease-out',
        }}
      />
    </div>
  );
};

export const NavigationProgress = () => (
  <Suspense fallback={null}>
    <NavigationProgressInner />
  </Suspense>
);
