import type { ReactNode } from 'react';

import { AuthWidget } from '@/features/account/ui/AuthWidget';
import { Footer } from '@/shared/components/Layout/Footer';
import { Header } from '@/shared/components/Layout/Header';

import { AppFrame } from './_components/AppFrame';

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <AppFrame
      header={<Header className="shrink-0" account={<AuthWidget />} />}
      footer={<Footer className="max-sm:hidden" />}
    >
      {children}
    </AppFrame>
  );
}
