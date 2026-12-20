'use client';

import { RotateCw } from 'lucide-react';
import { type ComponentType, type ReactNode, useEffect, useState } from 'react';

import { Button } from '@/shared/components/ui/button';
import { captureClientException } from '@/shared/lib/sentryClient';

// React.lazy は失敗した Promise も保持する。通信復帰後にその機能だけ再取得できるようにする。
export function loadOnDemand<Props extends object>(
  label: string,
  load: () => Promise<ComponentType<Props>>,
  { loading = null, compact = false }: { loading?: ReactNode; compact?: boolean } = {},
) {
  return function OnDemand(props: Props) {
    const [View, setView] = useState<ComponentType<Props> | 'failed' | null>(null);

    useEffect(() => {
      if (View !== null) return;
      let active = true;
      void load().then(
        (view) => {
          if (active) setView(() => view);
        },
        (error) => {
          if (!active) return;
          captureClientException(error);
          setView('failed');
        },
      );
      return () => {
        active = false;
      };
    }, [View]);

    if (View === null) return loading;
    if (View !== 'failed') return <View {...props} />;

    const retry = () => setView(null);
    const message = label + 'を読み込めませんでした。';
    if (compact) {
      return (
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-8"
          title={message + '再試行'}
          onClick={retry}
        >
          <RotateCw className="size-4" aria-hidden="true" />
        </Button>
      );
    }
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-4 text-sm">
        <p>{message}通信環境を確認してください。</p>
        <Button type="button" variant="outline" size="sm" onClick={retry}>
          再試行
        </Button>
      </div>
    );
  };
}
