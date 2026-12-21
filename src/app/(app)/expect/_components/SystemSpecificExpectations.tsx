'use client';

import { type FC, useState } from 'react';

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs';
import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';

import { Cthulhu6thOpposedPanel } from './systemSpecific/panels/Cthulhu6thOpposedPanel';
import { Cthulhu7thPanel } from './systemSpecific/panels/Cthulhu7thPanel';
import { DoubleCross3rdPanel } from './systemSpecific/panels/DoubleCross3rdPanel';
import { EmoklorePanel } from './systemSpecific/panels/EmoklorePanel';

const systems = [
  { id: 'Coc6th', label: 'クトゥルフ神話TRPG', Panel: Cthulhu6thOpposedPanel },
  { id: 'Coc7th', label: '新クトゥルフ神話TRPG', Panel: Cthulhu7thPanel },
  { id: 'emoklore', label: 'エモクロアTRPG', Panel: EmoklorePanel },
  { id: 'doublecross3rd', label: 'ダブルクロス3rd', Panel: DoubleCross3rdPanel },
];

export const SystemSpecificExpectations: FC = () => {
  // 先頭が選択中。開いたパネルだけを残し、画面を離れるまで入力を保持する。
  const [opened, setOpened] = useState([systems[0].id]);
  const select = (id: string) => {
    setOpened((previous) => [id, ...previous.filter((item) => item !== id)]);
    sendGoogleAnalyticsEvent('select_probability_system', { game_system: id });
  };

  return (
    <section className="@container space-y-4">
      <div className="space-y-1">
        <h2 className="text-xl font-bold text-slate-800">システム別予測</h2>
        <p className="text-sm leading-6 text-slate-600">
          ゲームシステム固有の判定ルールに合わせて、成功率や結果分布を計算できます。
        </p>
      </div>

      <Tabs value={opened[0]} onValueChange={select}>
        <TabsList className="grid h-auto w-full grid-cols-2 items-stretch @2xl:grid-cols-4">
          {systems.map(({ id, label }) => (
            <TabsTrigger key={id} value={id} className="min-w-0 px-1 text-balance whitespace-normal wrap-anywhere">
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        {systems.map(({ id, Panel }) => (
          <TabsContent key={id} value={id} forceMount hidden={opened[0] !== id}>
            {opened.includes(id) && <Panel />}
          </TabsContent>
        ))}
      </Tabs>
    </section>
  );
};
