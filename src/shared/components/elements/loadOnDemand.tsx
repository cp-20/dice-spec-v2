'use client';

import { IconRotateClockwise } from '@tabler/icons-react';
import { atom, useAtom } from 'jotai';
import { unwrap } from 'jotai/utils';
import { type ComponentType, type ReactNode, useMemo } from 'react';

import { Button } from '@/shared/components/ui/button';
import { captureClientException } from '@/shared/lib/sentryClient';

export function loadOnDemand<Props extends object>(
  label: string,
  load: () => Promise<ComponentType<Props>>,
  { loading = null, compact = false }: { loading?: ReactNode; compact?: boolean } = {},
) {
  const request = () =>
    load().catch((error) => {
      captureClientException(error);
      return null;
    });

  // SSRでは開始しない。再試行時は対象のPromiseだけを交換し、周囲の入力や描画を維持する。
  const createResource = () => {
    const resource = atom<ReturnType<typeof request>>();
    resource.onMount = (set) => set(request());
    return unwrap(resource);
  };

  return function OnDemand(props: Props) {
    const resource = useMemo(() => createResource(), []);
    const [View, setRequest] = useAtom(resource);
    if (View === undefined) return loading;
    if (View) return <View {...props} />;

    const retry = () => setRequest(request());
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
          <IconRotateClockwise className="size-4" aria-hidden="true" />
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
