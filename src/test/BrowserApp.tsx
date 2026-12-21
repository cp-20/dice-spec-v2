import { Provider } from 'jotai';
import type { PropsWithChildren } from 'react';
import { appRouterInstance } from 'vinext/shims/app-router-navigation';
import { AppRouterContext } from 'vinext/shims/internal/app-router-context';

import { Toaster } from '@/shared/components/ui/toaster';

export const BrowserRouter = ({ children }: PropsWithChildren) => {
  if (!AppRouterContext) throw new Error('App Router はブラウザでのみ利用できます');
  return (
    <AppRouterContext value={appRouterInstance}>
      <Provider>{children}</Provider>
    </AppRouterContext>
  );
};

export const BrowserApp = ({ children }: PropsWithChildren) => (
  <BrowserRouter>
    {children}
    <Toaster />
  </BrowserRouter>
);
