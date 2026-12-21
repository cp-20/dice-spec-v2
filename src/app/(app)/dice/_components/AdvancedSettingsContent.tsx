'use client';

import { type FC, useId } from 'react';

import { Label } from '@/shared/components/ui/label';
import { Slider } from '@/shared/components/ui/slider';
import { Switch } from '@/shared/components/ui/switch';

import { useAdvancedSettings } from './hooks/useAdvancedSettings';

export const AdvancedSettingsContent: FC = () => {
  const { advancedSettings, setAdvancedSettings } = useAdvancedSettings();
  const helpId = useId();
  const soundId = useId();
  const volumeId = useId();
  return (
    <div className="@container space-y-8 p-4">
      <div className="grid grid-cols-2 gap-2 @max-xs:grid-cols-1">
        <div className="flex items-center gap-2">
          <Switch
            id={helpId}
            checked={advancedSettings.showHelp}
            onCheckedChange={(showHelp) => setAdvancedSettings((prev) => ({ ...prev, showHelp }))}
          />
          <Label htmlFor={helpId}>ヘルプを表示する</Label>
        </div>
        <div className="flex items-center gap-2">
          <Switch
            id={soundId}
            checked={advancedSettings.playSound}
            onCheckedChange={(playSound) => setAdvancedSettings((prev) => ({ ...prev, playSound }))}
          />
          <Label htmlFor={soundId}>サウンドを再生する</Label>
        </div>
      </div>
      <div className="space-y-2">
        <p id={volumeId} className="text-sm font-medium">
          音量
        </p>
        <Slider
          aria-labelledby={volumeId}
          min={0}
          max={100}
          step={1}
          value={[advancedSettings.volume]}
          onValueChange={([volume]) => setAdvancedSettings((prev) => ({ ...prev, volume }))}
        />
      </div>
    </div>
  );
};
