import type { IconProps } from '@tabler/icons-react';
import { IconDice5, IconSearch, IconTimeline } from '@tabler/icons-react';
import type { NextPage } from 'next';
import Image from 'next/image';
import type { FC } from 'react';

import { CustomLink } from '@/shared/components/elements/CustomLink';
import { JsonLd } from '@/shared/components/elements/JsonLd';
import { TitleLogo } from '@/shared/components/elements/TitleLogo';
import { Footer } from '@/shared/components/Layout/Footer';
import { H2 } from '@/shared/components/Typography/H2';
import { Text } from '@/shared/components/Typography/Text';
import { Button } from '@/shared/components/ui/button';
import { appBaseUrl, type MetadataGenerator, metadataHelper, viewportGenerator } from '@/shared/lib/metadataGenerator';

import { LinkableIconPanel } from './_components/LinkableIconPanel';
import { Panel } from './_components/Panel';

export const generateMetadata: MetadataGenerator = async () => {
  return metadataHelper({
    title: 'TRPGのダイスロール・期待値計算・ココフォリアログ解析',
    description:
      'ダイススペックはTRPGのちょっとしたツールを集めたサービスです。1D100や2D6のダイスロール、期待値・成功率の計算、ココフォリアのログ解析・出目集計を基本無料で使えます。',
    path: '/',
  });
};
export const viewport = viewportGenerator();

const featureIcons: Record<string, FC<IconProps>> = {
  expect: IconSearch,
  dice: IconDice5,
  'analyze-logs': IconTimeline,
};

const LandingPage: NextPage = () => {
  return (
    <div className="flex min-h-screen w-full flex-col">
      {/* 検索結果のサイト名を「ダイススペック」として認識させる */}
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'WebSite',
          name: 'ダイススペック',
          alternateName: 'DiceSpec',
          url: appBaseUrl,
        }}
      />
      <main className="mx-auto flex w-full max-w-(--breakpoint-lg) flex-1 flex-col items-center gap-16 px-8 py-8 max-sm:px-4">
        <div className="mt-16 flex max-w-full items-center justify-center gap-8 max-md:mt-8 max-md:flex-col max-md:gap-2 max-sm:mt-4">
          <div>
            <Image
              src="/icon.svg"
              alt=""
              width={128}
              height={128}
              loading="eager"
              unoptimized
              className="size-32 max-sm:h-24 max-sm:w-24"
            />
          </div>

          <div className="flex max-w-full flex-col">
            <h1 className="max-w-full max-md:mx-auto max-md:px-4">
              <span className="sr-only">ダイススペック</span>
              <TitleLogo className="max-w-full text-slate-800 md:h-16 max-md:w-full" />
            </h1>

            <Text className="text-balance max-md:text-center">
              ダイススペックはTRPGのちょっとしたツールを集めたサービスです。
            </Text>
          </div>
        </div>

        <Button className="h-auto max-w-full whitespace-normal text-center font-bold" asChild>
          <CustomLink href="/expect">今すぐ使ってみる！</CustomLink>
        </Button>

        <div className="@container max-w-full wrap-anywhere">
          <H2 className="m-0 mb-4 border-none p-0 text-center text-xl">ダイススペックの機能</H2>

          <div className="flex gap-4 max-md:flex-col">
            {[
              {
                key: 'expect',
                title: 'ダイス予測',
                description:
                  'ダイスの期待値などを計算します。ダイスを振るときに、どういう結果が出るのかを予測できます。',
              },
              {
                key: 'dice',
                title: 'ダイスロール',
                description:
                  '1D6・2D6・1D100などの基本的なダイスから複雑な式まで振れます。クトゥルフ神話TRPGやシノビガミなど、ゲームシステム特有の判定にも対応しています。',
              },
              {
                key: 'analyze-logs',
                title: 'ログ解析',
                description:
                  'ココフォリアのログを分析してダイスの平均値や偏差値を計算します。「このセッションはダイス運悪かった気がするけど実際どうなんだろう？」と思っているあなた、ぜひ一度使ってみてください！　クトゥルフ神話TRPG、新クトゥルフTRPG、エモクロア、シノビガミに対応しています。',
              },
            ].map(({ key, title, description }) => (
              <LinkableIconPanel
                key={key}
                href={`/${key}`}
                icon={featureIcons[key]}
                label={title}
                contents={description}
                className="md:flex-1"
              />
            ))}
          </div>
        </div>

        <div className="@container max-w-full wrap-anywhere">
          <H2 className="m-0 mb-4 border-none p-0 text-center text-xl">ダイススペックの特長</H2>

          <div className="flex gap-4 max-md:flex-col">
            {[
              { label: '高度な機能', contents: '難しい計算や複雑な集計も、ダイススペックなら簡単にできます！' },
              {
                label: '軽快な動作',
                contents:
                  'ダイススペックはパフォーマンスを意識した設計になっており、処理を待つ時間はほとんどありません。',
              },
              {
                label: 'オープンソース',
                contents:
                  'ダイススペックは全てオープンソースで開発されており、誰でも自由に閲覧・修正提案を行うことができます。なのでユーザーも安心して使うことができます',
              },
            ].map(({ label, contents }) => (
              <Panel key={label} label={label} contents={contents} className="md:flex-1" />
            ))}
          </div>
        </div>

        <div className="@container max-w-full wrap-anywhere">
          <H2 className="m-0 mb-4 border-none p-0 text-center text-xl">クレジット</H2>

          <a
            className="underline hover:text-slate-500"
            href="https://www.flaticon.com/free-icons/dice"
            target="_blank"
            rel="noopener noreferrer"
          >
            Dice icons created by Tanah Basah - Flaticon
          </a>
        </div>

        <div>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm">
            <CustomLink href="/blogs" className="underline underline-offset-2 hover:text-slate-600">
              ブログ
            </CustomLink>

            <CustomLink href="/terms" className="underline underline-offset-2 hover:text-slate-600">
              利用規約
            </CustomLink>

            <CustomLink href="/privacy-policy" className="underline underline-offset-2 hover:text-slate-600">
              プライバシーポリシー
            </CustomLink>

            <CustomLink
              href="/specified-commercial-transactions"
              className="underline underline-offset-2 hover:text-slate-600"
            >
              特定商取引法に基づく表記
            </CustomLink>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default LandingPage;
