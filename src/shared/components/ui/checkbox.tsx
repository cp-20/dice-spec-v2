import type { ComponentPropsWithRef, FC } from 'react';

import { cn } from '@/shared/lib/shadcn-utils';

export const Checkbox: FC<Omit<ComponentPropsWithRef<'input'>, 'type'>> = ({ className, ...props }) => (
  <input
    {...props}
    type="checkbox"
    className={cn(
      'peer size-4 shrink-0 accent-primary focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
      className,
    )}
  />
);
