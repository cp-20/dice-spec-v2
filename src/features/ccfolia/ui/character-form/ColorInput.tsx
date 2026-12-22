import { IconCheck, IconHash, IconUserCircle } from '@tabler/icons-react';
import type { Ref } from 'react';

import type { CcfoliaEditorCharacter } from '@/features/ccfolia/model';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { checkIsDarkColor } from '@/shared/lib/isDarkColor';

type HexColorString = CcfoliaEditorCharacter['color'];

const colors = [
  '#222222',
  '#f44336',
  '#e91e63',
  '#9c27b0',
  '#673ab7',
  '#3f51b5',
  '#2196f3',
  '#03a9f4',
  '#00bcd4',
  '#009688',
  '#4caf50',
  '#8bc34a',
  '#cddc39',
  '#ffeb3b',
  '#ffc107',
  '#ff9800',
  '#ff5722',
  '#795548',
  '#607d8b',
  '#9e9e9e',
  '#e0e0e0',
];

type ColorInputProps = {
  ref?: Ref<HTMLInputElement>;
  value: HexColorString;
  onChange: (value: string) => void;
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
};

export const ColorInput = ({
  value,
  onChange,
  id,
  ref,
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid,
}: ColorInputProps) => {
  const selectedColor = value.toLowerCase();
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 rounded-md bg-[#2b2a2a] p-4">
        <IconUserCircle size="48" className="text-white" stroke="1" />
        <div className="min-w-0 space-y-1 wrap-anywhere">
          <div>
            <span className="font-bold" style={{ color: value }}>
              キャラ1
            </span>
            <span className="text-[#bdbdbd]"> - 今日 13:04</span>
          </div>
          <div className="text-white">これはテストメッセージです。キャラの名前に色が反映されます。</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2 rounded-md border p-[min(1rem,4vw)]">
        {colors.map((color) => {
          const selected = selectedColor === color;
          return (
            <Button
              key={color}
              type="button"
              variant="ghost"
              className="size-8 p-0 transition-opacity duration-75 hover:opacity-80"
              style={{ backgroundColor: color }}
              onClick={() => onChange(color)}
              aria-label={`チャットカラーに${color}を選択`}
              aria-pressed={selected}
            >
              {selected && (
                <IconCheck size="16" className={checkIsDarkColor(color) ? 'text-white' : 'text-slate-700'} />
              )}
            </Button>
          );
        })}

        <div className="relative w-40 max-w-full">
          <div className="absolute left-0 top-0 grid size-8 place-content-center rounded-s-md bg-slate-200">
            <IconHash size="16" />
          </div>
          <Input
            ref={ref}
            id={id}
            maxLength={7}
            value={value}
            placeholder="#888888"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => onChange(e.target.value)}
            className="h-8 pl-10 pr-2"
            aria-label="チャットカラーの16進カラーコード"
            aria-describedby={ariaDescribedBy}
            aria-invalid={ariaInvalid}
          />
        </div>
      </div>
    </div>
  );
};
