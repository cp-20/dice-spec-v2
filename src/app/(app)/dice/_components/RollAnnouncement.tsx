import { type FC, useState } from 'react';

export const RollAnnouncement: FC<{ roll?: { key: string; text: string } }> = ({ roll }) => {
  // oxlint-disable-next-line dice/no-state-copy -- 開いたときに残っている前回の結果は読み上げない。
  const [initialKey] = useState(roll?.key);
  return (
    <output className="sr-only" aria-live="polite">
      {roll && roll.key !== initialKey && <span key={roll.key}>{roll.text}</span>}
    </output>
  );
};
