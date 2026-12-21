import { IconPlus, IconTrash } from '@tabler/icons-react';
import { nanoid } from 'nanoid';
import { type ComponentPropsWithoutRef, type Ref } from 'react';

import {
  type CcfoliaEditorCharacter,
  MAX_CCFOLIA_CHARACTER_LABEL_LENGTH,
  MAX_CCFOLIA_CHARACTER_PARAMS,
  MAX_CCFOLIA_CHARACTER_PARAM_VALUE_LENGTH,
} from '@/features/ccfolia/model';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { cn } from '@/shared/lib/shadcn-utils';

import { replaceRow } from './inputValues';
import { type CompositeFieldFocusHandle, useCompositeFieldFocus } from './useCompositeFieldFocus';

type Parameter = CcfoliaEditorCharacter['params'][number];

type ParameterInputProps = Omit<ComponentPropsWithoutRef<'div'>, 'onChange'> & {
  ref?: Ref<CompositeFieldFocusHandle>;
  value: Parameter[];
  onChange: (value: Parameter[]) => void;
};

export const ParameterInput = ({ value, onChange, className, ref, ...rootProps }: ParameterInputProps) => {
  const { labelRef, fallbackRef, focusNeighbor } = useCompositeFieldFocus(ref);

  return (
    <div {...rootProps} className={cn('mt-4', className)}>
      <div className="space-y-2 @container">
        {value.map((parameter, index) => (
          <div key={parameter.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 @min-[17rem]:flex">
            <Input
              ref={labelRef(index)}
              maxLength={MAX_CCFOLIA_CHARACTER_LABEL_LENGTH}
              value={parameter.label}
              placeholder="ラベル"
              className="h-8 min-w-0 flex-1 px-2 @xs:h-10"
              onChange={(event) =>
                onChange(replaceRow(value, index, { ...parameter, label: event.currentTarget.value }))
              }
              aria-label="ラベル"
            />
            <Input
              maxLength={MAX_CCFOLIA_CHARACTER_PARAM_VALUE_LENGTH}
              value={parameter.value}
              placeholder="値"
              className="col-span-2 h-8 min-w-0 px-2 @min-[17rem]:w-1/4 @xs:h-10"
              onChange={(event) =>
                onChange(replaceRow(value, index, { ...parameter, value: event.currentTarget.value }))
              }
              aria-label="値"
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="col-start-2 row-start-1 size-8 shrink-0 @xs:size-10"
              aria-label={`${parameter.label}のパラメータを削除`}
              onClick={(event) => {
                if (event.detail === 0) focusNeighbor(index);
                onChange(value.filter((s) => s.key !== parameter.key));
              }}
            >
              <IconTrash className="@xs:h-6 @xs:w-6" />
            </Button>
          </div>
        ))}
      </div>
      <Button
        ref={fallbackRef}
        type="button"
        variant="secondary"
        className="mt-4 h-auto min-h-10 w-full whitespace-normal wrap-anywhere"
        disabled={value.length >= MAX_CCFOLIA_CHARACTER_PARAMS}
        onClick={() => {
          onChange([
            ...value,
            {
              key: nanoid(),
              label: '',
              value: '0',
            },
          ]);
        }}
      >
        <IconPlus />
        <span>新しいパラメータを追加</span>
      </Button>
    </div>
  );
};
