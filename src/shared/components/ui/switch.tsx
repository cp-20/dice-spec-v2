import type { ComponentPropsWithRef, FC } from 'react';

import { cn } from '@/shared/lib/shadcn-utils';

export const Switch: FC<Omit<ComponentPropsWithRef<'input'>, 'type' | 'role'>> = ({ className, ...props }) => (
  <input
    {...props}
    type="checkbox"
    // oxlint-disable-next-line jsx-a11y/role-has-required-aria-props -- チェックボックスの状態はブラウザが伝える。aria-checkedの併用は禁止されている。
    role="switch"
    className={cn(
      'h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full border-2 border-transparent bg-input transition-colors ease-out-quint checked:bg-primary focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
      'before:block before:size-5 before:rounded-full before:bg-background before:shadow-lg before:ease-out-quint checked:before:translate-x-5 motion-safe:before:transition-transform forced-colors:before:bg-[CanvasText]',
      className,
    )}
  />
);
