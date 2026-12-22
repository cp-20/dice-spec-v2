import type { ComponentPropsWithRef, FC } from 'react';

import { cn } from '@/shared/lib/shadcn-utils';

const variants = {
  default: 'bg-primary text-primary-foreground hover:bg-primary/90 active:bg-primary/80',
  destructive: 'bg-destructive text-destructive-foreground hover:bg-destructive/90 active:bg-destructive/80',
  outline: 'border border-input bg-background hover:bg-accent hover:text-accent-foreground active:bg-slate-200',
  secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/80 active:bg-slate-200',
  ghost: 'hover:bg-accent hover:text-accent-foreground active:bg-slate-200',
  link: 'text-primary underline-offset-4 hover:underline',
};

const sizes = {
  default: 'px-4 py-2',
  sm: 'h-9 rounded-md px-3',
  lg: 'h-11 rounded-md px-8',
  icon: 'size-10',
};

interface ButtonStyle {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  className?: string;
}

export const buttonClass = ({ variant = 'default', size = 'default', className }: ButtonStyle = {}) =>
  cn(
    'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors duration-100 active:duration-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50',
    variants[variant],
    sizes[size],
    className,
  );

export const Button: FC<ComponentPropsWithRef<'button'> & ButtonStyle> = ({ variant, size, className, ...props }) => (
  <button type="button" {...props} className={buttonClass({ variant, size, className })} />
);
