'use client';

import type * as LabelPrimitive from '@radix-ui/react-label';
import { Slot } from '@radix-ui/react-slot';
import * as React from 'react';
import {
  Controller,
  type ControllerProps,
  type FieldPath,
  type FieldValues,
  FormProvider,
  useFormContext,
} from 'react-hook-form';

import { Label } from '@/shared/components/ui/label';
import { cn } from '@/shared/lib/shadcn-utils';

const Form = FormProvider;

type FormFieldContextValue<
  TFieldValues extends FieldValues = FieldValues,
  TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
> = {
  name: TName;
};

const FormFieldContext = React.createContext<FormFieldContextValue | null>(null);

const FormField = <
  TFieldValues extends FieldValues = FieldValues,
  TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
>({
  ...props
}: ControllerProps<TFieldValues, TName>) => {
  return (
    <FormFieldContext.Provider value={{ name: props.name }}>
      <Controller {...props} />
    </FormFieldContext.Provider>
  );
};

const useFormField = () => {
  const fieldContext = React.useContext(FormFieldContext);
  const itemContext = React.useContext(FormItemContext);
  const form = useFormContext();

  if (!fieldContext) {
    throw new Error('useFormField should be used within <FormField>');
  }

  if (!itemContext) throw new Error('useFormField should be used within <FormItem>');
  const { id } = itemContext;

  return {
    ...itemContext,
    formItemId: `${id}-form-item`,
    error: form.getFieldState(fieldContext.name, form.formState).error,
  };
};

type FormItemContextValue = {
  id: string;
  descriptionId?: string;
  messageId?: string;
  setDescriptionId: (id: string | undefined) => void;
  setMessageId: (id: string | undefined) => void;
};

const FormItemContext = React.createContext<FormItemContextValue | null>(null);

const FormItem: React.FC<React.ComponentPropsWithRef<'div'>> = ({ ref, className, ...props }) => {
  const id = React.useId();
  const [descriptionId, setDescriptionId] = React.useState<string>();
  const [messageId, setMessageId] = React.useState<string>();

  return (
    <FormItemContext.Provider value={{ id, descriptionId, messageId, setDescriptionId, setMessageId }}>
      <div ref={ref} className={cn('space-y-2', className)} {...props} />
    </FormItemContext.Provider>
  );
};
FormItem.displayName = 'FormItem';

const FormLabel: React.FC<React.ComponentPropsWithRef<typeof LabelPrimitive.Root>> = ({ ref, className, ...props }) => {
  const { error, formItemId } = useFormField();

  return <Label ref={ref} className={cn(error && 'text-destructive', className)} htmlFor={formItemId} {...props} />;
};
FormLabel.displayName = 'FormLabel';

const FormControl: React.FC<React.ComponentPropsWithRef<typeof Slot>> = ({
  ref,
  'aria-describedby': external,
  ...props
}) => {
  const { error, formItemId, descriptionId, messageId } = useFormField();

  return (
    <Slot
      ref={ref}
      id={formItemId}
      aria-describedby={[external, descriptionId, messageId].filter(Boolean).join(' ') || undefined}
      aria-invalid={!!error}
      {...props}
    />
  );
};
FormControl.displayName = 'FormControl';

// 条件付きで表示する説明やエラーは、実際にマウントしている間だけ読み上げ先に含める。
const useDescriptionId = (id: string | undefined, register: (value: string | undefined) => void) => {
  React.useLayoutEffect(() => {
    if (!id) return;
    register(id);
    return () => register(undefined);
  }, [id, register]);
};

const FormDescription: React.FC<React.ComponentPropsWithRef<'p'>> = ({ ref, className, id, ...props }) => {
  const { formItemId, setDescriptionId } = useFormField();
  const descriptionId = id ?? `${formItemId}-description`;
  useDescriptionId(descriptionId, setDescriptionId);
  return <p ref={ref} id={descriptionId} className={cn('text-sm text-muted-foreground', className)} {...props} />;
};
FormDescription.displayName = 'FormDescription';

const FormMessage: React.FC<React.ComponentPropsWithRef<'p'>> = ({ ref, className, children, id, ...props }) => {
  const { error, formItemId, setMessageId } = useFormField();
  const body = error ? (children ?? String(error.message ?? '')) : undefined;
  const formMessageId = id ?? `${formItemId}-message`;
  useDescriptionId(body ? formMessageId : undefined, setMessageId);

  if (!body) return null;

  return (
    <p
      ref={ref}
      id={formMessageId}
      role="alert"
      className={cn('text-sm font-medium text-destructive', className)}
      {...props}
    >
      {body}
    </p>
  );
};
FormMessage.displayName = 'FormMessage';

export { Form, FormItem, FormLabel, FormControl, FormDescription, FormMessage, FormField };
