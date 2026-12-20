'use client';

import { AdvancedSettings } from './AdvancedSettings';
import { DiceBotHelp } from './DiceBotDescription';
import { DiceCommandInput } from './DiceCommandInput';
import { DiceOutput } from './DiceOutput';
import { GameSystemSelect } from './GameSystemSelect';
import { useDiceRoll } from './hooks/useDiceRoll';
import { QuickInput } from './QuickInput';

export const AdvancedDiceRollPanel = () => {
  const { audioRef, ...roll } = useDiceRoll();
  return (
    <div className="space-y-12">
      <div className="space-y-4">
        <div>
          <div className="mb-2 text-sm font-bold">ゲームシステム</div>
          <GameSystemSelect />
        </div>

        <DiceOutput />
        <QuickInput {...roll} />
        <DiceCommandInput {...roll} />
        {/* oxlint-disable-next-line jsx-a11y/media-has-caption -- 発話のない効果音。出目と成否は出力欄で読み取れる。 */}
        <audio aria-hidden="true" src="/dice.wav" preload="none" ref={audioRef} />
      </div>
      <DiceBotHelp />
      <AdvancedSettings />
    </div>
  );
};
