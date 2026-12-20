import { useRef } from 'react';

import { useAdvancedSettings } from './useAdvancedSettings';

// 通常入力とクイック入力で1つの再生位置を共有し、連打しても効果音を重ねない。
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
