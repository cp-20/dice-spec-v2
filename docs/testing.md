# テスト

## 変更箇所からテストを選ぶ

仕様を調べるときは、変更する実装と同じディレクトリのテストと、関連する [E2E](../e2e) を読む。
不具合を修正するときは、再現するテストが修正前に失敗し、修正後に通ることを確認する。

テストを実行せずに仕様を探すには、`pnpm test:specs <ファイル名の一部>` でテスト名を一覧する。
末尾に `--json` を付けると、ファイル名と行番号も取得できる。
静的に読み取るため、パラメータ化したテストは代表の名前だけが表示される。入力ごとの期待値は該当箇所で確認する。対象ファイルは[テスト実行と共通の設定](../vitest.projects.ts)で決まる。
準備処理には `emulator.seed()` のように役割が分かる名前を使う。`testEnv.seed()` のように `test` で始まる呼び出しはテスト名として拾われることがある。
ブラウザでの一連の操作は `pnpm test:e2e --list`、条件を変えて回遊するテストは `pnpm explore --list` で探せる。

| 確かめたいこと                                             | テストの場所                                                     | コマンド                |
| ---------------------------------------------------------- | ---------------------------------------------------------------- | ----------------------- |
| 計算、パーサー、状態遷移、デプロイ処理                     | `*.test.ts`、`*.dom.test.ts`、`*.test.tsx`、`scripts/*.test.mjs` | `pnpm test`             |
| キーボード、フォーカス、クリップボード、ブラウザの保存領域 | `*.browser.test.ts(x)`                                           | `pnpm test:browser`     |
| SDK経由の認証、保存、競合、外部サービスとの通信            | `*.emulator.test.ts(x)`、`*.browser.emulator.test.tsx`           | `pnpm test:integration` |
| 上記3種類の実行とカバレッジの集計                          | [Vitestの設定](../vitest.config.ts)                              | `pnpm test:coverage`    |
| FirestoreとStorageの権限、許可するデータの形               | `firebase/*.rules.test.ts`                                       | `pnpm test:firebase`    |
| 本番ビルドの画面遷移、保存後の再読み込み、復旧             | `e2e/**/*.e2e.ts`                                                | `pnpm test:e2e`         |

## 初回の準備と実行

[環境セットアップ](../README.md#環境セットアップ) に沿ってNode.jsとpnpmを用意する。
Firebase Emulatorには [指定バージョンのJava](../.java-version)、ブラウザを使うテストにはChromiumも必要になる。

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install --with-deps chromium
pnpm test:coverage
pnpm test:firebase
pnpm test:e2e
```

対象を絞るときは、`pnpm test`、`pnpm test:browser`、`pnpm test:integration`、`pnpm test:e2e` の後ろにファイル名の一部を付ける。
Vitestは `-t`、Playwrightは `-g` でテスト名も指定できる。
`pnpm test:integration` は対象を絞った場合もエミュレータを自動で起動し、検証後に停止する。

通常のE2Eは失敗時にスクリーンショットを残す。CIでは再試行のトレースと動画も記録し、再試行で成功した場合も成果物として保存する。
初回の通信や操作を調べるときは `pnpm test:e2e <ファイル名の一部> --trace=on` で対象を絞り、出力された `trace.zip` を `pnpm exec playwright show-trace <パス>` で開く。

開発サーバーや依存関係の設定を変更したときは `pnpm test:e2e:dev` も実行する。
事前バンドルを作り直し、初回の操作が再読み込みで消えないことを確認する。通常のE2Eと同じポートを使うため、別々に実行する。

FirefoxやWebKitでも同じ操作を検証するときは、`pnpm exec playwright install firefox webkit` で準備し、`EXPLORE_BROWSER=firefox pnpm test:e2e` または `EXPLORE_BROWSER=webkit pnpm test:e2e` を実行する。
標準のChromiumでは全件を実行する。CDPによる文字サイズの変更やクリップボードの権限付与を使うテストは `*.chromium.e2e.ts` に分ける。
オフラインの検証には [通信を切断するフィクスチャ](../e2e/fixtures/offline.ts) の `setOffline` を使う。FirefoxではブラウザをオフラインにするだけではService Workerからの通信が残るため、テストごとに配信元への接続も切る。

## 条件を変えて回遊する

`pnpm explore` は本番用ビルドとローカルのエミュレータを起動し、操作の順序と入力を生成する。利用できる端末は [探索設定](../playwright.explore.config.ts) または `pnpm explore --list` で確認する。使うシードは起動時に決まり、全端末が同じ入力を使う。出目と通信の順序は固定しない。

```sh
pnpm explore
EXPLORE_SEED=37 pnpm explore --project=phone --repeat-each=3
pnpm exec playwright install webkit firefox
EXPLORE_BROWSER=webkit EXPLORE_SEED=37 pnpm explore --project=phone
EXPLORE_BROWSER=firefox EXPLORE_SEED=37 pnpm explore --project=phone
pnpm bench:browser --repeat-each=3
```

`--repeat-each=3` は37、38、39のようにシードを1つずつ進める。失敗時は出力にあるシード、端末、テスト名を指定し、繰り返しなしで再現する。画像とトレースは `exploration-results/` に残り、`pnpm exec playwright show-trace <trace.zipのパス>` で確認できる。`EXPLORE_SHOTS=1` を指定すると成功時も各チェックの画像を保存する。複数人やエージェントが並行する手順と一時テストの書き方は [探索的テスト](../.agents/skills/exploratory-testing/SKILL.md) を参照する。再現した不具合は最小の入力と操作に絞り、通常のテストに加える。

`pnpm bench:browser` は新しいブラウザコンテキストで順番に計測する。実行中は他の負荷を減らし、同じ環境で複数回測った中央値を比較する。`BENCH` 行には水和を確認するまでの時間、初期通信が落ち着くまでのJavaScriptと画像の件数とサイズ、最も時間がかかった画像の読み込み時間、操作開始から結果の描画までの時間を出力する。数値は端末や同時実行数に左右されるため、CIでは不要な依存の読み込みやレイアウトなど再現可能な性質を検証する。

## 仕様をテストにする

- テスト名には入力や操作と期待する結果を書く。内部の呼び出し順を固定せず、画面の表示、保存内容、HTTP応答など、利用側から観測できる結果を検証する。
- 正常系に加え、値の省略、ゼロ、境界の内外、不正な入力を区別する。計算は小さな入力の全列挙や、保存されるべき性質でも照合する。
- 状態を持つ処理では、成功、失敗、再試行、複数の操作が重なったときに残るデータを確かめる。既存データの読み込み、初回更新、再読み込みを分けて検証する。
- 仕様に複数の解釈があるときは、結果が分かれる最小の例でユーザーに確認する。決まった挙動は該当するテストや型に反映する。
- 複数の保存先に書き込むときは、どれを正とするかを決める。保存先ごとに通信を遮断し、成功した書き込みが残ることと、再試行で別の端末の更新を失わないことを確認する。
- 画面の操作はVitest Browser Modeで検証する。画面をまたぐ操作、ブラウザの履歴、サーバーから配信される内容はPlaywrightで検証する。
- [カバレッジの対象と閾値](../vitest.config.ts) は行・文・関数・分岐に適用する。RulesとE2Eは別途実行する。`coverage/gaps.txt` と `coverage/index.html` で未検証の振る舞いを探し、不要な分岐は削除する。
- 実際の入力やエミュレータで再現できない箇所に限り、最小の分岐や文に `/* v8 ignore if -- @preserve 理由 */` などで制約と代わりの確認方法を記す。[Lint](../scripts/oxlint.mjs) が理由のない除外やファイル単位の除外を検出する。

## 性質を検証する

入力の組み合わせが多い処理では、個別の例に加えて、どの入力でも成り立つ条件を検証する。
`fast-check` が失敗時に出す `seed` と `path` を `fc.assert` に渡すと、生成した入力を再現できる。
エンジンが返す乱数は固定せず、構造化された出目や成否と表示文字列の解析結果を照合する。
失敗した場合はコマンド、出力、エンジンのバージョンを確認し、再発を防ぐ最小の例を固定テストに加える。
依存ライブラリの更新時には、現行版で生成した結果と、過去版の実例の両方を照合する。

`pnpm test` では実際のBCDiceで少数の例を生成し、計算結果を代表的な入力で検証する。
エンジン、解析、計算を更新したときは、`pnpm test:properties` でCIと同じ試行数を実行する。
このとき、[BCDiceの全ゲームシステム](../src/shared/lib/bcdice/loader.isolated.test.ts) を実際に読み込み、共通のダイスを振れることも確認する。
試行数と対象の条件は [BCDiceの出力](../src/features/log-analysis/ccfolia/bcdice.isolated.test.ts)、[ダイスの和と差](../src/features/dice-expectation/expecter/signedDice.test.ts)、[確率の丸め](<../src/app/(app)/expect/_components/systemSpecific/percent.test.ts>) のテストで確認できる。

`pnpm bench` では数値計算とログ解析を測る。ログ解析はゲーム判別、初回集計、絞り込み、重複するファイルの結合を分けて比較する。
同じ環境と入力を使い、計算が完了する例と上限で打ち切る例を分けて測る。
処理時間は実行環境に依存するため、テストでは計算量の境界と結果を検証する。

## 外部サービスとテストデータ

モック、スパイ、時計や乱数の差し替え、ブラウザでの応答の差し替えを使わない。
実際のSDKでエミュレータに接続する。
障害の再現には通信の遮断、権限の変更、別クライアントからの同時更新などを使う。
エミュレータが起動できないときはテストを失敗させる。
エミュレータと本番の挙動が異なるときは、個別のテストで避けず、[エミュレータへのパッチ](../patches/firebase-tools@16.0.1.patch) で本番に合わせ、すべてのテストに反映する。
パッチが当たらない版に更新するとインストールが失敗する。そのときは差が残っているかを確認し、残っていなければパッチを外す。

## 並列実行とデータの分離

Node.jsだけで動く `*.test.ts` は同じワーカーでモジュールを再利用する。
テスト間で引き継ぐ必要がある状態は作らない。
環境変数は [setEnv](../src/test/env.ts) で変えると、テストの終了時に元へ戻る。
プロトタイプの拡張など、他のテストに影響するライブラリを読み込む場合は `*.isolated.test.ts` を使う。
DOMが必要なテストは `*.dom.test.ts` または `*.test.tsx` に置く。
DOM、Chromium、Firebaseのテストはファイルごとに隔離する。
実行順による影響は `pnpm test --sequence.shuffle --sequence.seed=42` のようにシードを指定して再現する。
CIと同じ順序と試行数で実行するには `pnpm test:ci` を使う。

Firebaseの接続先は [結合テスト用](../firebase/firebase-integration.json) と [E2E用](../firebase/firebase-e2e.json) を分ける。
同じポートにEmulatorを二重起動しない。
本番用ビルドを共有するときは `pnpm explore:serve` を1つ起動し、同じマシンで `EXPLORE_SHARED=1 pnpm test:e2e` や `EXPLORE_SHARED=1 pnpm explore` を並行して実行できる。
共有中に実装を変更したらサーバーを起動し直す。通常のE2Eは起動時に同じブラウザの前回の結果を消すため、並行実行ではブラウザを分けるか、`--output` で別々の出力先を指定する。
アプリの結合テストはファイルごとに異なる `demo-` プロジェクトとバケットを使い、[共通の初期化処理](../src/test/firebase.ts) で同じRulesを読み込む。
文書とファイルは各テストの終了時に破棄する。
初期データの投入と結果の確認には管理者権限を使えるが、検証する操作にはアプリと同じ認証とSecurity Rulesを適用する。
保存結果は共通の初期化処理の `read` で確かめる。アプリと同じ接続で読むと、同じ文書を購読している間は `getDocFromServer` でも古い内容が返ることがあり、[Lint](../scripts/oxlint.mjs) が検出する。
待ち時間は [共通の設定](../src/test/domSetup.ts) に任せ、個別に短くしない。後から現れる要素は `findBy` か `waitFor` で待つと、[すぐに操作できる状態](../src/test/domSetup.browser.test.tsx) で受け取れる。
送信中のログアウトなど、応答と操作の順序で結果が変わる状態は、[要求を止める補助関数](../src/test/heldRequests.ts) で操作が済むまで応答を届かせずに作る。
Googleログインのポップアップは公開SDKを `apis.google.com` から読み込み、認証はAuth Emulatorで行う。

[Stripe](../src/test/billing.ts)、[Discord](../src/test/discord.ts)、[Sentry](../src/test/sentry.ts) のHTTPエミュレータはローカルで動く。
テスト用のURLやメールアドレスには `dicespec.test` とそのサブドメイン、または `.invalid` を使う。
ローカルの接続先には `localhost`、`127.0.0.1`、`::1` を使える。
本番データや実課金には接続しない。

## Stripe E2E

`STRIPE_E2E_SECRET_KEY` に専用 Stripe Sandbox のテストキーを設定して `pnpm test:e2e:stripe` を実行する。[指定バージョンのJava](../.java-version) と Stripe CLI が必要。Firebase Emulator・Stripe CLI の Webhook 転送・Workers の本番ビルドを起動し、実際の Sandbox 契約作成と解約から Firestore 更新、ブラウザ表示、再読み込み後の状態まで検証する。署名の欠落・不正な署名による契約状態の変更も拒否されることを確認する。

Firebaseの接続先は [Sandbox用の設定](../firebase/firebase-stripe-e2e.json) を使う。アプリのポートとビルド先は通常のE2Eと共通のため、別々に実行する。実行ごとに顧客・商品・価格を作り、終了時に顧客と契約を削除して商品と価格をアーカイブする。本番キーは拒否し、接続障害や認証切れはテストを失敗させる。試用期間内に解約するため、決済完了画面や有料請求の成功までは検証しない。

Sandbox キーはローカルの環境変数で渡し、リポジトリや Playwright の成果物に保存しない。CLI 認証で発行された期限付きキーを使う場合は期限前に更新する。

CI では同じリポジトリ内の PR で実行する。fork 由来の PR はジョブ条件で除外し、Sandbox キーを渡さない。キーはリポジトリ Secret `STRIPE_E2E_SECRET_KEY` に登録する。
