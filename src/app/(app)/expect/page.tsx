import { IconSearch } from '@tabler/icons-react';
import type { NextPage } from 'next';

import { InlineCommand } from '@/app/(app)/_components/InlineCommand';
import { PageDescriptionContainer, PageDescriptionText } from '@/app/(app)/_components/PageDescription';
import { PageTitle } from '@/app/(app)/_components/PageTitle';
import { type MetadataGenerator, metadataHelper, viewportGenerator } from '@/shared/lib/metadataGenerator';

import { DiceCommandInput } from './_components/DiceCommandInput';
import { ExpectationGuide } from './_components/ExpectationGuide';
import { ExpectResultDistributionChart } from './_components/ExpectResultDistributionChart';
import { ExpectResultStats } from './_components/ExpectResultStats';
import { SystemSpecificExpectations } from './_components/SystemSpecificExpectations';

export const generateMetadata: MetadataGenerator = async () => {
  return metadataHelper({
    title: 'ダイスの期待値・確率計算 | 3D6・2D6・1D100の成功率',
    description:
      '3D6・2D6・1D100などダイスの期待値と確率分布を計算できる無料ツールです。1D100<=50や2D6>=10の成功率、クトゥルフ神話TRPGの対抗ロールの勝率も確認できます。',
    path: '/expect',
  });
};

export const viewport = viewportGenerator();

const ExpectPage: NextPage = () => (
  <div className="space-y-12">
    <div>
      <PageTitle icon={IconSearch}>ダイス予測</PageTitle>
      <PageDescriptionContainer>
        <PageDescriptionText>
          <InlineCommand>1d6</InlineCommand>や<InlineCommand>1D100</InlineCommand>
          といったダイスの期待値を計算することで、ダイスを振るときにどういう結果が出るのかを予測できます。
        </PageDescriptionText>
        <PageDescriptionText>
          さらに<InlineCommand>1d100&lt;=10</InlineCommand>や<InlineCommand>2D6&gt;=10</InlineCommand>
          と入力することで、その確率も知ることができます。
        </PageDescriptionText>
      </PageDescriptionContainer>
    </div>

    <DiceCommandInput />

    <ExpectResultStats />

    <ExpectResultDistributionChart />

    <SystemSpecificExpectations />

    <ExpectationGuide />
  </div>
);

export default ExpectPage;
