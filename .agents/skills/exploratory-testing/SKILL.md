---
name: exploratory-testing
description: DiceSpecの実ブラウザを回遊し、状態の食い違い、表示崩れ、意図しないアニメーションや操作不能を探す。Playwrightで条件を変えた探索、発見の再現、回帰テストへの移行を依頼されたときに使う。
---

# 探索的テスト

[テスト方針](../../../docs/testing.md) と担当範囲の既存テストを確認する。未検証の遷移を1つ選び、操作の前後で保たれるべき性質を決める。例は「保存失敗後も編集内容を失わない」「表示を切り替えて戻っても行の合計が合う」「拡大しても閉じる操作に届く」。

## 実行

`pnpm explore` は本番用ビルドとローカルのエミュレータを起動し、操作の順序と入力を生成する。利用できる端末は [探索設定](../../../playwright.explore.config.ts) または `pnpm explore --list` で確認する。使うシードは起動時に決まり、全端末が同じ入力を使う。出目と通信の順序は固定しない。

```sh
pnpm explore
EXPLORE_SEED=37 pnpm explore --project=phone --repeat-each=3
pnpm exec playwright install webkit firefox
EXPLORE_BROWSER=webkit EXPLORE_SEED=37 pnpm explore --project=phone
EXPLORE_BROWSER=firefox EXPLORE_SEED=37 pnpm explore --project=phone
```

- `--repeat-each=3` は37、38、39のようにシードを1つずつ進める。失敗時は出力にあるシード、端末、テスト名を指定し、繰り返しなしで再現する。画像とトレースは `exploration-results/` に残り、`pnpm exec playwright show-trace <trace.zipのパス>` で確認できる。
- 実ユーザーの情報、外部送信、本番環境、通信のモックは使わない。
- 本番用ビルドは `pnpm explore:serve` を1つ起動すると共有でき、同じマシンで `EXPLORE_SHARED=1 pnpm explore` や `EXPLORE_SHARED=1 pnpm test:e2e` を並行して実行できる。実装を変更したらサーバーを起動し直す。通常のE2Eは起動時に同じブラウザの前回の結果を消すため、並行実行ではブラウザを分けるか、`--output` で別々の出力先を指定する。
- 委任はユーザーが依頼した場合のみ。指定されたモデルを使い、担当ごとに異なる操作と条件を割り当てる。親がサーバーを共有し、起動した人が終了する。担当者は別名の一時テストを使い、共有中のデータを一括消去しない。
- 同じシードでブラウザを切り替え、タップやスクロール、キーボード操作の違いを確認する。実機で確認した範囲とブラウザで再現した範囲を区別する。

## 独自の探索

[e2e/explore/journey.explore.ts](../../../e2e/explore/journey.explore.ts) を参考に、`e2e/explore/local/<固有名>.explore.ts` を作る。`../fixtures` の `test` と `expect` を使い、`page.goto` から開始する。`activate(locator)` は端末に合わせてクリックかタップを行う。状態が変わったら表示内容を確認し、`await checkpoint('操作名')` で横溢れ、ダイアログの位置、動きの軽減、未処理例外を調べる。同じ `test` の引数に `firebaseUser` を加えると、そのテスト専用の利用者でログインしてから始まる。ログアウト後の再ログインは `await firebaseUser.signIn()` で行える。初回も再ログイン時も、準備完了後に `page.goto` で目的のページを開く。

```sh
EXPLORE_LOCAL=1 EXPLORE_SHARED=1 EXPLORE_SEED=41 pnpm explore --project=landscape e2e/explore/local/resize.explore.ts
```

- 縦横切替、文字拡大、同じ位置の連打、キーボード操作、戻る・進む、再読み込みを組み合わせる。文字を2倍にするときは [標準フォントの変更例](../../../e2e/text-size.chromium.e2e.ts) と同じく、遷移前にChromiumの標準サイズを32pxにする。
- 固定時間の待機を避け、意味のある表示や保存完了を待つ。既知の問題が混じった場合も検査は有効なままにして、報告を新規の発見と分ける。
- `EXPLORE_SHOTS=1` で各チェック時の画像を残せる。`exploration-results/` のトレースや画像はローカルだけで扱う。見切れは対象とスクロール可能な親の矩形を比較し、操作不能と意図された内部スクロールを区別する。
- 発見ごとに最小入力、操作、期待、実測、再現回数、条件を報告する。裏付けがない推測と仕様判断が必要な点は分ける。修正する場合は失敗する最小テストを通常のテスト群に加え、修正後に同じ条件と別の条件で再確認する。

## 描画の速さ

`pnpm bench:browser --repeat-each=3` は新しいブラウザコンテキストで順番に計測する。実行中は他の負荷を減らし、同じ環境で複数回測った中央値を比較する。`BENCH` 行には、水和を確認するまでの時間、初期通信が落ち着くまでのJavaScriptと画像の件数とサイズ、最も時間がかかった画像の読み込み時間、操作開始から結果の描画までの時間を出力する。数値は端末や同時実行数に左右されるため、CIでは不要な依存の読み込みやレイアウトなど再現可能な性質を検証する。
