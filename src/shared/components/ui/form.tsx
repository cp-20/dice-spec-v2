'use client';

import { cloneElement, type HTMLAttributes, type ReactElement, useId } from 'react';
import {
  type Control,
  type ControllerRenderProps,
  type FieldPath,
  type FieldValues,
  type UseControllerProps,
  useController,
} from 'react-hook-form';

import { Label } from '@/shared/components/ui/label';
import { cn } from '@/shared/lib/shadcn-utils';

type FieldProps<T extends FieldValues, Name extends FieldPath<T>> = UseControllerProps<T, Name> & {
  control: Control<T>;
  label: string;
  description?: string;
  descriptionPosition?: 'before' | 'after';
  errorMessage?: string;
  'aria-describedby'?: string;
  render: (field: ControllerRenderProps<T, Name>) => ReactElement<HTMLAttributes<HTMLElement>>;
};

export const FormField = <T extends FieldValues, Name extends FieldPath<T>>({
  label,
  description,
  descriptionPosition = 'after',
  errorMessage,
  'aria-describedby': external,
  render,
  ...props
}: FieldProps<T, Name>) => {
  const id = useId();
  const {
    field,
    fieldState: { error },
  } = useController(props);
  const message = error && (errorMessage ?? error.message);
  const descriptionId = description && id + '-description';
  const messageId = message && id + '-message';
  const hint = description && (
    <p id={descriptionId} className="text-sm text-muted-foreground">
      {description}
    </p>
  );

  return (
    <div className="space-y-2">
      <Label htmlFor={id} className={cn('mb-2 block', error && 'text-destructive')}>
        {label}
      </Label>
      {descriptionPosition === 'before' && hint}
      {cloneElement(render(field), {
        id,
        'aria-invalid': !!error,
        'aria-describedby': [external, descriptionId, messageId].filter(Boolean).join(' ') || undefined,
      })}
      {descriptionPosition === 'after' && hint}
      {message && (
        <p id={messageId} role="alert" className="text-sm font-medium text-destructive">
          {message}
        </p>
      )}
    </div>
  );
};
