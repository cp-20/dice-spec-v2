import { IconDice5 } from '@tabler/icons-react';
import type { NextPage } from 'next';

import { DiceRollGuide } from '@/features/dice/DiceRollGuide';
import { DiceRollModeTabs } from '@/features/dice/DiceRollModeTabs';
import { SimpleDiceInput } from '@/features/dice/SimpleDiceInput';
import { SimpleDiceOutput } from '@/features/dice/SimpleDiceOutput';
import { SimpleDiceQuickInput } from '@/features/dice/SimpleDiceQuickInput';
import { PageDescriptionContainer, PageDescriptionText } from '@/shared/components/elements/PageDescription';
import { PageTitle } from '@/shared/components/elements/PageTitle';
import { type MetadataGenerator, metadataHelper, viewportGenerator } from '@/shared/lib/metadataGenerator';

export const generateMetadata: MetadataGenerator = async () => {
  return metadataHelper({
    title: 'ダイスロール | 1D100・1D6・2D6をすぐ振れるTRPGダイス',
    description:
      '1D100・1D6・2D6・3D6などをブラウザですぐ振れる無料のダイスロールツールです。BCDiceに対応し、クトゥルフ神話TRPGやシノビガミなどの判定も行えます。',
    path: '/dice',
  });
};

export const viewport = viewportGenerator();

const DicePage: NextPage = () => {
  return (
    <div className="space-y-6 sm:space-y-12">
      <div>
        <PageTitle icon={IconDice5}>ダイスロール</PageTitle>
        <PageDescriptionContainer>
          <PageDescriptionText className="max-sm:text-sm/5">
            基本のダイスはシンプルで、ゲームごとの判定はアドバンスドで振れます。
          </PageDescriptionText>
        </PageDescriptionContainer>
      </div>

      <DiceRollModeTabs
        simpleTabContent={
          <div className="mx-auto max-w-xl space-y-6">
            <SimpleDiceOutput />
            <div className="@container space-y-3">
              <SimpleDiceInput />
              <SimpleDiceQuickInput />
            </div>
          </div>
        }
      />

      <DiceRollGuide />
    </div>
  );
};

export default DicePage;
