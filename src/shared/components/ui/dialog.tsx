'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import { IconX } from '@tabler/icons-react';
import * as React from 'react';

import { cn } from '@/shared/lib/shadcn-utils';

const Dialog = DialogPrimitive.Root;

const DialogTrigger = DialogPrimitive.Trigger;

const DialogPortal = DialogPrimitive.Portal;

const DialogOverlay: React.FC<React.ComponentPropsWithRef<typeof DialogPrimitive.Overlay>> = ({
  ref,
  className,
  ...props
}) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn('fixed inset-0 z-50 bg-slate-950/50 overlay-fade', className)}
    {...props}
  />
);
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

type DialogContentProps = React.ComponentPropsWithRef<typeof DialogPrimitive.Content> & {
  title: string;
  description: string;
};

const DialogContent: React.FC<DialogContentProps> = ({ title, description, ref, className, children, ...props }) => (
  <DialogPortal>
    <DialogOverlay />
    <DialogPrimitive.Content
      ref={ref}
      className={cn(
        'fixed left-1/2 top-1/2 z-50 grid grid-cols-1 grid-rows-[auto_minmax(0,1fr)] max-h-[calc(100dvh-2rem)] w-[calc(100%-min(1.5rem,6vw))] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-lg border bg-background shadow-xl overlay-fade',
        className,
      )}
      {...props}
    >
      <DialogPrimitive.Title className="max-h-[45dvh] overflow-y-auto pl-[min(1.5rem,5vw)] pr-[60px] pt-[min(1.25rem,5vw)] pb-3 text-lg leading-tight font-semibold tracking-tight wrap-anywhere">
        {title}
      </DialogPrimitive.Title>
      <div className="grid min-w-0 grid-cols-1 auto-rows-max gap-4 overflow-y-auto overscroll-contain [scrollbar-gutter:stable] px-[min(1.5rem,5vw)] pt-1 pb-6">
        <DialogPrimitive.Description className="text-sm text-muted-foreground">
          {description}
        </DialogPrimitive.Description>
        {children}
      </div>
      <DialogPrimitive.Close
        aria-label="閉じる"
        className="absolute right-[8px] top-[10px] grid size-10 max-h-[44px] max-w-[44px] place-items-center rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none"
      >
        <IconX className="size-4" aria-hidden="true" />
      </DialogPrimitive.Close>
    </DialogPrimitive.Content>
  </DialogPortal>
);
DialogContent.displayName = DialogPrimitive.Content.displayName;

const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2', className)} {...props} />
);
DialogFooter.displayName = 'DialogFooter';

export { Dialog, DialogTrigger, DialogContent, DialogFooter };
