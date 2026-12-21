import * as ToastPrimitives from '@radix-ui/react-toast';
import { cva, type VariantProps } from 'class-variance-authority';
import { X } from 'lucide-react';
import * as React from 'react';

import { cn } from '@/shared/lib/shadcn-utils';

const ToastProvider = ToastPrimitives.Provider;

const ToastViewport: React.FC<React.ComponentPropsWithRef<typeof ToastPrimitives.Viewport>> = ({
  ref,
  className,
  ...props
}) => (
  <ToastPrimitives.Viewport
    ref={ref}
    className={cn(
      'fixed top-0 z-100 flex max-h-dvh w-full flex-col-reverse p-[min(1rem,4vw)] sm:bottom-0 sm:right-0 sm:top-auto sm:flex-col md:max-w-[420px]',
      className,
    )}
    {...props}
  />
);
ToastViewport.displayName = ToastPrimitives.Viewport.displayName;

const toastVariants = cva(
  'group pointer-events-auto relative flex min-h-0 w-full overflow-hidden rounded-md border p-[min(1.5rem,4vw)] pr-8 shadow-lg motion-safe:transition-all data-[swipe=cancel]:translate-x-0 data-[swipe=end]:translate-x-[var(--radix-toast-swipe-end-x)] data-[swipe=move]:translate-x-[var(--radix-toast-swipe-move-x)] data-[swipe=move]:transition-none motion-safe:data-[state=open]:animate-in motion-safe:data-[state=closed]:animate-out motion-safe:data-[swipe=end]:animate-out data-[state=closed]:fade-out-80 data-[state=closed]:slide-out-to-right-full data-[state=open]:slide-in-from-top-full sm:data-[state=open]:slide-in-from-bottom-full',
  {
    variants: {
      variant: {
        default: 'border bg-background text-foreground',
        destructive: 'destructive group border-destructive bg-destructive text-destructive-foreground',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

const Toast: React.FC<
  React.ComponentPropsWithRef<typeof ToastPrimitives.Root> & VariantProps<typeof toastVariants>
> = ({ ref, className, variant, ...props }) => {
  return <ToastPrimitives.Root ref={ref} className={cn(toastVariants({ variant }), className)} {...props} />;
};
Toast.displayName = ToastPrimitives.Root.displayName;

const ToastClose: React.FC<React.ComponentPropsWithRef<typeof ToastPrimitives.Close>> = ({
  ref,
  className,
  ...props
}) => (
  <ToastPrimitives.Close
    ref={ref}
    className={cn(
      'absolute right-2 top-2 rounded-md p-1 text-foreground/50 opacity-0 transition-opacity [@media(hover:none)]:opacity-100 hover:text-foreground focus:opacity-100 focus:outline-hidden focus:ring-2 group-hover:opacity-100 group-[.destructive]:text-red-300 hover:group-[.destructive]:text-red-50 focus:group-[.destructive]:ring-red-400 focus:group-[.destructive]:ring-offset-red-600',
      className,
    )}
    toast-close=""
    {...props}
  >
    <X className="size-4" />
  </ToastPrimitives.Close>
);
ToastClose.displayName = ToastPrimitives.Close.displayName;

const ToastTitle: React.FC<React.ComponentPropsWithRef<typeof ToastPrimitives.Title>> = ({
  ref,
  className,
  ...props
}) => <ToastPrimitives.Title ref={ref} className={cn('text-sm font-semibold', className)} {...props} />;
ToastTitle.displayName = ToastPrimitives.Title.displayName;

const ToastDescription: React.FC<React.ComponentPropsWithRef<typeof ToastPrimitives.Description>> = ({
  ref,
  className,
  ...props
}) => <ToastPrimitives.Description ref={ref} className={cn('text-sm opacity-90', className)} {...props} />;
ToastDescription.displayName = ToastPrimitives.Description.displayName;

type ToastProps = React.ComponentPropsWithoutRef<typeof Toast>;

export { type ToastProps, ToastProvider, ToastViewport, Toast, ToastTitle, ToastDescription, ToastClose };
