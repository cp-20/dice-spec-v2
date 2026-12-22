import { IconAdjustments, IconChevronDown } from '@tabler/icons-react';
import type { FC } from 'react';

import { AdvancedSettingsContent } from './AdvancedSettingsContent';

export const AdvancedSettings: FC = () => (
  <details className="group border-y">
    <summary className="flex cursor-pointer items-center gap-2 p-2 font-bold hover:underline [&::-webkit-details-marker]:hidden">
      <IconAdjustments aria-hidden="true" />
      高度な設定
      <IconChevronDown
        className="ml-auto size-4 shrink-0 ease-out-quint group-open:rotate-180 motion-safe:transition-transform"
        aria-hidden="true"
      />
    </summary>
    <AdvancedSettingsContent />
  </details>
);
