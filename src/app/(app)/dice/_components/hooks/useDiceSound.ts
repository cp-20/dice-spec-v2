import { useRef } from 'react';

import { useAdvancedSettings } from './useAdvancedSettings';

export const useDiceSound = () => {
  const { advancedSettings } = useAdvancedSettings();
  const audioRef = useRef<HTMLAudioElement>(null);

  const play = () => {
    const audio = audioRef.current;
    if (!advancedSettings.playSound || !audio) return;
    audio.volume = advancedSettings.volume / 100;
    audio.currentTime = 0;
    audio.play().catch(() => undefined);
  };

  return { play, audioRef };
};
