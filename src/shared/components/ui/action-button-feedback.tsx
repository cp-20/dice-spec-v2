import type { ReactNode } from 'react';

import { cn } from '@/shared/lib/shadcn-utils';

export type ActionButtonState = 'idle' | 'pending' | 'success';

type ActionButtonFeedbackProps = {
  state: ActionButtonState;
  idle: ReactNode;
  pending?: ReactNode;
  success: ReactNode;
};

export const ActionButtonFeedback = ({ state, idle, pending, success }: ActionButtonFeedbackProps) => {
  const states = [
    { key: 'idle' as const, content: idle },
    ...(pending === undefined ? [] : [{ key: 'pending' as const, content: pending }]),
    { key: 'success' as const, content: success },
  ];

  return (
    <span className="relative grid min-w-0 grid-cols-1 place-items-center overflow-y-clip">
      {states.map(({ key, content }) => (
        <span
          key={key}
          aria-hidden={key !== state}
          className={cn(
            'col-start-1 row-start-1 inline-flex min-w-0 max-w-full items-center justify-center gap-2 whitespace-normal wrap-anywhere',
            key === state
              ? 'motion-safe:transition-opacity motion-safe:duration-100'
              : 'pointer-events-none opacity-0 [&_.animate-spin]:animate-none',
          )}
        >
          {content}
        </span>
      ))}
    </span>
  );
};
