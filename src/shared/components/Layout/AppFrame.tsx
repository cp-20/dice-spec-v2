'use client';

import { usePathname } from 'next/navigation';
import type { FC, ReactNode } from 'react';

import { BottomNavigation } from '@/shared/components/Layout/BottomNavigation';
import { SideNavigation } from '@/shared/components/Layout/SideNavigation';
import { Toaster } from '@/shared/components/ui/toaster';
import { normalizePathname, isNavPath, isSpecialPagePath } from '@/shared/lib/navigation';

type AppFrameProps = {
  header: ReactNode;
  footer: ReactNode;
  children?: ReactNode;
};

export const AppFrame: FC<AppFrameProps> = ({ children, header, footer }) => {
  const pathname = usePathname();
  const normalized = normalizePathname(pathname);

  if (!isNavPath(normalized) && !isSpecialPagePath(normalized)) {
    return <>{children}</>;
  }

  const active = isNavPath(normalized) ? normalized : null;

  return (
    <div className="flex h-dvh flex-col">
      {header}
      <div className="flex min-h-0 flex-1">
        <SideNavigation active={active} className="h-full max-w-1/3 shrink-0 overflow-y-auto max-md:hidden" />
        {/* 読み上げ用の絶対配置要素も本文内に収め、ページ全体がスクロールしないようにする。 */}
        <div data-page-scroll className="relative min-w-0 flex-1 overflow-y-auto">
          <div className="flex h-full flex-col">
            <main className="flex-1 p-8 max-sm:px-4 w-full max-w-6xl mx-auto">{children}</main>
            {footer}
          </div>
        </div>
      </div>
      <BottomNavigation className="shrink-0 md:hidden" active={active} />

      <Toaster />
    </div>
  );
};
