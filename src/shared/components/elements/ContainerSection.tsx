import { type ComponentProps, type FC, type ReactNode, useId } from 'react';

import { cn } from '@/shared/lib/shadcn-utils';

type ContainerSectionProps = {
  label?: ReactNode;
  scrollable?: boolean;
};

export const ContainerSection: FC<ComponentProps<'section'> & ContainerSectionProps> = ({
  scrollable = false,
  label,
  className,
  children,
  ...props
}) => {
  const labelId = useId();
  return (
    <section
      aria-labelledby={label ? labelId : undefined}
      className={cn('rounded-md border p-4', scrollable && 'max-h-40 overflow-y-auto pretty-scrollbar', className)}
      {...props}
    >
      {label && (
        <div id={labelId} className="mb-3 font-bold">
          {label}
        </div>
      )}
      <div>{children}</div>
    </section>
  );
};
