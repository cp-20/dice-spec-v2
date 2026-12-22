import { toPng } from 'html-to-image';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';

import type { DiceResultForCharacter } from '@/features/log-analysis/model';

import { SharingAnalysisResultScreen } from './SharingAnalysisResultScreen';

export const generateAnalysisOgImage = async (
  result: Pick<DiceResultForCharacter, 'summary'>,
  scenarioName: string,
) => {
  const container = document.createElement('div');
  container.style.cssText = 'position:fixed;inset:-2000px auto auto -2000px;width:1200px;height:630px';
  const image = document.createElement('div');
  image.style.cssText = 'width:100%;height:100%';
  container.appendChild(image);
  document.body.appendChild(container);

  const root = createRoot(image);
  try {
    // 背景タブで停止する requestAnimationFrame に依存せず、描画後の DOM を画像化する。
    flushSync(() => root.render(<SharingAnalysisResultScreen scenarioName={scenarioName} analysisResult={result} />));
    // 端末の画素密度を掛けると画像が肥大化し、Storageの容量制限にかかる。
    return await toPng(image, { pixelRatio: 1 });
  } finally {
    root.unmount();
    container.remove();
  }
};
