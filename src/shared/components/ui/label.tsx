import type { ComponentPropsWithRef, FC } from 'react';

import { cn } from '@/shared/lib/shadcn-utils';

export const Label: FC<ComponentPropsWithRef<'label'> & { htmlFor: string }> = ({ htmlFor, className, ...props }) => (
  <label
    {...props}
    htmlFor={htmlFor}
    className={cn(
      'text-sm leading-none font-medium peer-disabled:cursor-not-allowed peer-disabled:opacity-70',
      className,
    )}
  />
);
