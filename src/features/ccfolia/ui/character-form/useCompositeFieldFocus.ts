import { type Ref, useImperativeHandle, useRef } from 'react';

export type CompositeFieldFocusHandle = {
  focus: () => void;
};

export const useCompositeFieldFocus = (ref?: Ref<CompositeFieldFocusHandle>) => {
  const labels = useRef<(HTMLInputElement | null)[]>([]);
  const fallbackRef = useRef<HTMLButtonElement>(null);
  const labelRef = (index: number) => (input: HTMLInputElement | null) => {
    labels.current[index] = input;
  };
  const focusNeighbor = (index: number) => {
    (labels.current[index + 1] ?? labels.current[index - 1] ?? fallbackRef.current)?.focus();
  };

  useImperativeHandle(
    ref,
    () => ({
      focus: () => (labels.current[0] ?? fallbackRef.current)?.focus(),
    }),
    [],
  );

  return { labelRef, fallbackRef, focusNeighbor };
};
