import { useId } from 'react';

import { Checkbox } from '@/shared/components/ui/checkbox';
import { Label } from '@/shared/components/ui/label';

interface Props {
  checked: boolean;
  onChange: (value: boolean) => void;
}

export const RecordVisibilityField = ({ checked, onChange }: Props) => {
  const id = useId();
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        <Checkbox
          id={id}
          checked={checked}
          aria-describedby={`${id}-description`}
          onCheckedChange={(value) => onChange(value === true)}
        />
        <Label htmlFor={id} className="cursor-pointer">
          ダイスログの原文を公開する
        </Label>
      </div>
      <p id={`${id}-description`} className="pl-6 text-xs leading-relaxed text-muted-foreground">
        オフにすると原文だけが非公開になります。公開・限定公開では、各ロールの出目・技能名・目標値・成否をグラフ用に共有します。
      </p>
    </div>
  );
};
