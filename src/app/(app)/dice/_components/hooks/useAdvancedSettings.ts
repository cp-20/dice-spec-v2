import { useAtom } from 'jotai';

import { type AdvancedSettings, AdvancedSettingsFormSchema } from '@/app/(app)/dice/_components/advancedSettingsSchema';
import { atomWithLocalStorage } from '@/shared/lib/atomWithLocalStorage';

const advancedSettingsAtom = atomWithLocalStorage<AdvancedSettings>(
  'dice-advanced-settings',
  {
    showHelp: true,
    playSound: false,
    volume: 50,
  },
  AdvancedSettingsFormSchema,
);

export const useAdvancedSettings = () => {
  const [advancedSettings, setAdvancedSettings] = useAtom(advancedSettingsAtom);
  return { advancedSettings, setAdvancedSettings };
};
