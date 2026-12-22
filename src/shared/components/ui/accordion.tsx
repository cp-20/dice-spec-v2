'use client';

import * as AccordionPrimitive from '@radix-ui/react-accordion';
import { IconChevronDown } from '@tabler/icons-react';
import * as React from 'react';

import { cn } from '@/shared/lib/shadcn-utils';

const Accordion = AccordionPrimitive.Root;

const AccordionItem: React.FC<React.ComponentPropsWithRef<typeof AccordionPrimitive.Item>> = ({
  ref,
  className,
  ...props
}) => <AccordionPrimitive.Item ref={ref} className={cn('border-b', className)} {...props} />;
AccordionItem.displayName = 'AccordionItem';

const AccordionTrigger: React.FC<React.ComponentPropsWithRef<typeof AccordionPrimitive.Trigger>> = ({
  ref,
  className,
  children,
  ...props
}) => (
  <AccordionPrimitive.Header className="flex">
    <AccordionPrimitive.Trigger
      ref={ref}
      className={cn(
        'flex flex-1 items-center justify-between py-4 font-medium hover:underline [&[data-state=open]>svg]:rotate-180',
        className,
      )}
      {...props}
    >
      {children}
      <IconChevronDown className="size-4 shrink-0 motion-safe:transition-transform ease-out-quint" aria-hidden="true" />
    </AccordionPrimitive.Trigger>
  </AccordionPrimitive.Header>
);
AccordionTrigger.displayName = AccordionPrimitive.Trigger.displayName;

const AccordionContent: React.FC<React.ComponentPropsWithRef<typeof AccordionPrimitive.Content>> = ({
  ref,
  className,
  children,
  ...props
}) => (
  <AccordionPrimitive.Content
    ref={ref}
    className={cn(
      'overflow-hidden text-sm data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down',
      className,
    )}
    {...props}
  >
    <div className="pb-4 pt-0">{children}</div>
  </AccordionPrimitive.Content>
);
AccordionContent.displayName = AccordionPrimitive.Content.displayName;

export { Accordion, AccordionItem, AccordionTrigger, AccordionContent };
