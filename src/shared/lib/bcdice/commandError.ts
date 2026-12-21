import type Result from 'bcdice/lib/result';

// BCDiceのfailureは判定失敗を表し、コマンドエラーとは別。既知のメッセージだけを区別する。
const errors = [
  /^ゼロ除算が発生したため計算できませんでした$/,
  /^繰り返し回数は1以上、\d+以下としてください$/,
  /^Repeatコマンドの重複はできません$/,
  /^項目数は\d+以下としてください$/,
  /^面数は1以上、\d+以下としてください$/,
  /^無限ロールの条件がまちがっています$/,
  /^条件が間違っています。.+振り足し目標値を指定してください。$/,
  /^クリティカル値が低すぎます。\d+以上を指定してください。$/,
  /^크리티컬치가 너무 낮습니다\. \d+ 이상을 지정해주세요\.$/,
  /^ボーナス・ペナルティダイスの値は-\d+以上、\d+以下としてください$/,
  /^보너스, 페널티 주사위의 값은 -\d+ 이상, \d+ 이하로 지정해 주세요\.$/,
  /^請將獎勵・懲罰骰的數量設置在-\d+以上及\d+以下$/,
  /^キーナンバーは\d+までです$/,
  /^威力最大为\d+$/,
  /^C値を\d+以上にしてください$/,
  /^请输入\d+以上的C值$/,
];

export function commandError(result: Result): string | null {
  // CHOICEなどで同じ文が出ることがある。実際に振った結果はそのまま使う。
  if (result.rands.length > 0) return null;
  for (const line of result.text.split(/\r?\n/)) {
    if (line.startsWith('繰り返し対象のコマンドが実行できませんでした (')) {
      return '繰り返し対象のコマンドが実行できませんでした';
    }
    const message = line.split(' ＞ ').at(-1)!;
    if (errors.some((pattern) => pattern.test(message))) return message;
  }
  return null;
}
