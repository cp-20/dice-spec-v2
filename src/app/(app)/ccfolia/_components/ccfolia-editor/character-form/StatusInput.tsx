import { IconPlus, IconTrash } from '@tabler/icons-react';
import { nanoid } from 'nanoid';
import { type ComponentPropsWithoutRef, type Ref } from 'react';

import {
  type CcfoliaEditorCharacter,
  MAX_CCFOLIA_CHARACTER_LABEL_LENGTH,
  MAX_CCFOLIA_CHARACTER_STATUSES,
} from '@/features/ccfolia/model';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { cn } from '@/shared/lib/shadcn-utils';

import { readNumber, replaceRow } from './inputValues';
import { type CompositeFieldFocusHandle, useCompositeFieldFocus } from './useCompositeFieldFocus';

type Status = CcfoliaEditorCharacter['status'][number];

type StatusInputProps = Omit<ComponentPropsWithoutRef<'div'>, 'onChange'> & {
  ref?: Ref<CompositeFieldFocusHandle>;
  value: Status[];
  onChange: (value: Status[]) => void;
};

export const StatusInput = ({ value, onChange, className, ref, ...rootProps }: StatusInputProps) => {
  const { labelRef, fallbackRef, focusNeighbor } = useCompositeFieldFocus(ref);

  return (
    <div {...rootProps} className={cn('mt-4', className)}>
      <div className="space-y-2 @container">
        {value.map((status, index) => (
          <div key={status.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 @min-[17rem]:flex">
            <Input
              ref={labelRef(index)}
              maxLength={MAX_CCFOLIA_CHARACTER_LABEL_LENGTH}
              value={status.label}
              placeholder="ラベル"
              className="h-8 min-w-0 flex-1 px-2 @xs:h-10"
              onChange={(event) => onChange(replaceRow(value, index, { ...status, label: event.currentTarget.value }))}
              aria-label="ラベル"
            />
            <div className="col-span-2 grid grid-cols-2 gap-2 @min-[17rem]:contents">
              <Input
                type="number"
                step="any"
                value={status.value ?? ''}
                placeholder="現在値"
                className="h-8 min-w-0 px-1.5 @min-[17rem]:w-1/5 @xs:h-10"
                onChange={(event) =>
                  onChange(replaceRow(value, index, { ...status, value: readNumber(event.currentTarget) }))
                }
                aria-label="現在値"
              />
              <Input
                type="number"
                step="any"
                value={status.max ?? ''}
                placeholder="最大値"
                className="h-8 min-w-0 px-1.5 @min-[17rem]:w-1/5 @xs:h-10"
                onChange={(event) =>
                  onChange(replaceRow(value, index, { ...status, max: readNumber(event.currentTarget) }))
                }
                aria-label="最大値"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="col-start-2 row-start-1 size-8 shrink-0 @xs:size-10"
              aria-label={`${status.label}のステータスを削除`}
              onClick={(event) => {
                if (event.detail === 0) focusNeighbor(index);
                onChange(value.filter((s) => s.key !== status.key));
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
        disabled={value.length >= MAX_CCFOLIA_CHARACTER_STATUSES}
        onClick={() => {
          onChange([
            ...value,
            {
              key: nanoid(),
              label: '',
              value: 0,
              max: 0,
            },
          ]);
        }}
      >
        <IconPlus />
        <span>新しいステータスを追加</span>
      </Button>
    </div>
  );
};
