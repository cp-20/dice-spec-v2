'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { type ComponentProps, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { isInternalPageClick } from '@/shared/lib/navigation';

const START_EVENT = 'dice-spec:navigation-progress-start';
const COMPLETE_EVENT = 'dice-spec:navigation-progress-complete';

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
  const displayedUrl = useRef('');
  const statusRef = useRef<ProgressStatus>('idle');
  const positions = useRef(new Map<string, number>());

  useLayoutEffect(() => {
    const panel = document.querySelector<HTMLElement>('[data-page-scroll]');
    const scroller = panel ?? document.documentElement;
    // 同じURLでもリンクから開き直すと別の履歴になる。初回とアンカー移動はブラウザに任せる。
    const entry = window.navigation?.currentEntry;
    let key = entry ? pathname + entry.key : '';
    if (displayedUrl.current && !location.hash) {
      scroller.scrollTop = positions.current.get(key) ?? 0;
    }
    if (!key) return;
    const target = panel ?? document;
    const save = () => positions.current.set(key, scroller.scrollTop);
    // 同じパスの別の履歴へ一度に戻ると、pathname は変化しない。
    const restoreSamePath = () => {
      const current = window.navigation?.currentEntry;
      if (!current || location.pathname !== pathname || location.hash) return;
      key = pathname + current.key;
      scroller.scrollTop = positions.current.get(key) ?? 0;
    };
    target.addEventListener('scroll', save);
    window.addEventListener('popstate', restoreSamePath);
    return () => {
      target.removeEventListener('scroll', save);
      window.removeEventListener('popstate', restoreSamePath);
    };
  }, [pathname]);

  useEffect(() => {
    let frame: number | undefined;
    let timeout: number | undefined;
    let hideTimeout: number | undefined;

    const update = (next: ProgressStatus) => {
      statusRef.current = next;
      setStatus(next);
    };
    const clearScheduled = () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
      window.clearTimeout(hideTimeout);
    };
    const complete = () => {
      if (statusRef.current === 'idle') return;
      clearScheduled();
      update('complete');
      hideTimeout = window.setTimeout(() => update('idle'), 200);
    };
    const start = () => {
      clearScheduled();
      update('starting');
      frame = requestAnimationFrame(() => update('running'));
      timeout = window.setTimeout(complete, 10_000);
    };

    const startHistory = () => {
      if (displayedUrl.current !== window.location.pathname + window.location.search) start();
    };
    window.addEventListener(START_EVENT, start);
    window.addEventListener(COMPLETE_EVENT, complete);
    window.addEventListener('popstate', startHistory);
    return () => {
      clearScheduled();
      window.removeEventListener(START_EVENT, start);
      window.removeEventListener(COMPLETE_EVENT, complete);
      window.removeEventListener('popstate', startHistory);
    };
  }, []);

  useEffect(() => {
    displayedUrl.current = window.location.pathname + window.location.search;
    window.dispatchEvent(new Event(COMPLETE_EVENT));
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
