import { bench, run } from 'mitata';

import {
  calculateCthulhu7thOpposedRoll,
  calculateCthulhu7thRoll,
  calculateDoubleCross3rdExplodingDice,
  calculateEmokloreSuccessDistribution,
} from './system-specific';

for (const modifier of [0, 2, -2]) {
  bench(`クトゥルフ7版 単独判定 補正${modifier}`, () => void calculateCthulhu7thRoll(60, modifier));
  bench(`クトゥルフ7版 対抗ロール 補正${modifier}/${modifier}`, () =>
    void calculateCthulhu7thOpposedRoll(60, 50, modifier, modifier));
}

bench('ダブルクロス3rd 40個・クリティカル値2', () => void calculateDoubleCross3rdExplodingDice(40, 2, 0));
bench('エモクロア 20個・技能値7', () => void calculateEmokloreSuccessDistribution(20, 7));

await run();
