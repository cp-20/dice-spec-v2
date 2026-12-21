import { diceExpecter } from '.';

const evaluate = (command: string) => {
  const result = diceExpecter(command);
  if (!result.success) throw new Error(`${command}: ${result.message}`);
  return result;
};

test.each([
  '',
  '()',
  '1d6()',
  '()1d6',
  '1d6+()2',
  '1(2)',
  '(1)(2)',
  '1d6(2+1)',
  '(1+)2',
  '(1d6+)2',
  '(1d6+)',
  '1d6++2',
  '1d6*/2',
  '1d6+',
  '*2',
  '1d6x',
  '1d6?2',
  '1d6/0',
  '0d6',
  '0bd6',
  '0d6+1d6',
  '1d6>=+1',
  '1d6>.5',
  '1d6<=1.',
  '1d6=1',
  '1d6>=1>=2',
  '1d6<=1e3',
  '1d0',
  '01bd00',
  '1pd0',
  '１Ｄ０',
  '1 2d6',
  '1d 6',
  '1 bd6',
  '1b d6',
  '1d6 > = 3',
  '1d6 >= 1 2',
  '1d6 <= - 1',
  '1d6 <= 2. 5',
  '1\t2',
])('不完全な式や無効な出目 %j を部分的に計算しない', (command) => {
  expect(diceExpecter(command)).toEqual({ success: false, message: expect.any(String) });
});

test.each(['d', 'bd', 'pd'])('面数を省略した %s だけ6面を補う', (kind) => {
  expect(evaluate(`2${kind}`)).toEqual(evaluate(`2${kind}6`));
});

test('加算が3万回続く式は呼び出しスタックの深さによらず計算できる', () => {
  expect(evaluate('1+'.repeat(30_000) + '1').mean).toBe(30_001);
});

test.each(['1d10000', '2bd10000', '1pd10000', '1d100*100+1d100', '1d10000*10000'])(
  '途中も含めて出目がちょうど1万通りなら、値の幅が広くても計算する (%s)',
  (command) => {
    expect(Object.keys(evaluate(command).distribution)).toHaveLength(10_000);
  },
);

test.each([
  '1d10001',
  '1d1000000',
  '2bd10001',
  '1pd10001',
  '2d5001',
  '1d5001+1d5001',
  '1d5001-1d5001',
  '1d101*100+1d100',
  '1d10000+1d2',
  '1d10001*0',
])('出目が1万通りを超える式を途中で打ち切り、上限を伝える (%s)', (command) => {
  expect(diceExpecter(command)).toMatchObject({ success: false, limit: 'outcomes' });
});

test('同じ面数の通常ダイスの和はまとめて振った場合と一致する', () => {
  expect(evaluate('1d1000+(1d1000+1d1000)')).toEqual(evaluate('3d1000'));
  expect(evaluate(Array(100).fill('1d100').join('+'))).toEqual(evaluate('100d100'));
});

test('同じ面数でまとめられる和と差は100万組の枠を使わず、括弧内の符号も出目に反映する', () => {
  expect(evaluate('11d100+11d100')).toEqual(evaluate('22d100'));
  expect(evaluate('11d100-11d100')).toEqual(evaluate('22d100-1111'));
  expect(evaluate('11d100-(11d100-1d100)')).toEqual(evaluate('23d100-1111'));
  expect(evaluate('(1d1001-1d1001)+(1d1001-1d1001)')).toEqual(evaluate('4d1001-2004'));
});

test('まとめると個数の上限を超える和は、元の式どおりに計算する', () => {
  expect(evaluate('1000d1+1d1')).toMatchObject({ mean: 1001 });
  expect(evaluate('1000d1-1d1')).toMatchObject({ mean: 999 });
});

test('同じ面数の通常ダイスの差は左右の個数が違っても、全出目を引き算した分布になる', () => {
  for (let faces = 1; faces <= 6; faces++) {
    for (let left = 1; left <= 3; left++) {
      const count = faces ** 4;
      const frequencies = new Map<number, number>();
      for (let i = 0; i < count; i++) {
        let value = 0;
        for (let j = 0; j < 4; j++) {
          const roll = (Math.floor(i / faces ** j) % faces) + 1;
          value += j < left ? roll : -roll;
        }
        frequencies.set(value, (frequencies.get(value) ?? 0) + 1);
      }
      const { distribution } = evaluate(`${left}d${faces}-${4 - left}d${faces}`);
      expect(Object.keys(distribution)).toHaveLength(frequencies.size);
      for (const [value, frequency] of frequencies) expect(distribution[value]).toBeCloseTo(frequency / count, 12);
    }
  }
});

test('最大値や最小値を使うダイスは和を取る前にそれぞれの出目を決める', () => {
  expect(evaluate('2bd6+1d6').distribution[2]).toBeCloseTo(1 / 216, 12);
  expect(evaluate('1d6+2pd6').distribution[12]).toBeCloseTo(1 / 216, 12);
  expect(evaluate('1d6-2bd6').distribution[5]).toBeCloseTo(1 / 216, 12);
});

test('分布の直積は100万組まで計算し、同じ値になる組み合わせをまとめる', () => {
  expect(Object.keys(evaluate('1d625-1d1600').distribution)).toHaveLength(2224);
  expect(diceExpecter('1d625-1d1600+1')).toMatchObject({ success: false, limit: 'work' });
  expect(diceExpecter('1d625-1d1601')).toMatchObject({ success: false, limit: 'work' });
  expect(diceExpecter('1d10001-1d10001')).toMatchObject({ success: false, limit: 'outcomes' });
  expect(diceExpecter('1d1000+1d1001')).toMatchObject({ success: false, limit: 'work' });
});

test('式全体で合計100万組まで計算し、定数も1通りとして数える', () => {
  // 1,000組の加算と999,000組の減算で上限ちょうどになる。
  expect(evaluate('1d1000+1-1d999').mean).toBeCloseTo(1.5);
  expect(diceExpecter('1d1000+1-1d999+1')).toMatchObject({ success: false, limit: 'work' });
  expect(evaluate('1d9999' + '+1'.repeat(11)).range).toEqual({ min: 12, max: 10010 });
});

test('括弧ごとの組み合わせ数を合算し、次の式には持ち越さない', () => {
  expect(diceExpecter('(1d1000-1d500)*0+(1d1000-1d500)*0')).toMatchObject({ success: false, limit: 'work' });
  expect(diceExpecter('1001d1')).toMatchObject({ success: false, limit: 'work' });
  expect(evaluate('1d6').mean).toBe(3.5);
});

test.each(['9'.repeat(310), '1d6<=' + '9'.repeat(310), '9'.repeat(160) + '*' + '9'.repeat(160)])(
  '有限な数で表せない定数・比較対象・演算結果はエラーにする (%#)',
  (command) => {
    expect(diceExpecter(command)).toMatchObject({ success: false });
  },
);

test('全角入力・大文字・演算子や括弧の周囲の空白を正規化し、優先順位を守る', () => {
  expect(evaluate(' （ ３Ｄ４ － ２ ） ＊ ４ ／ ２ ＋ １ ＜＝ ２．５ ')).toEqual(evaluate('(3d4-2)*4/2+1<=2.5'));
  expect(evaluate('12 / 2 / 3 - 4 - 3')).toMatchObject({ mean: -5, distribution: { '-5': 1 } });
});

test('負の小数を含む両端の比較では等号を含める', () => {
  expect(evaluate('(1d4-3)/2 >= -0.5')).toMatchObject({
    chance: 0.75,
    target: { sign: '>=', text: '-0.5', boundary: -0.5 },
  });
  expect(evaluate('(1d4-3)/2<=-0.5')).toMatchObject({ chance: 0.5 });
  expect(evaluate('1d100<=100')).toMatchObject({ chance: 1 });
  expect(evaluate('3d6>=3')).toMatchObject({ chance: 1 });
});

test('小数を足し引きして比較値と等しくなった出目を、以上にも以下にも含める', () => {
  expect(evaluate('1d3/10+1/10<=0.3')).toMatchObject({ chance: expect.closeTo(2 / 3, 12) });
  expect(evaluate('1d3/10-1/10>=0.2')).toMatchObject({ chance: expect.closeTo(1 / 3, 12) });
});

test.each([
  [2, 5],
  [3, 6],
  [5, 10],
])('分母が%iと%iの式の分布と小数比較を全12通りの出目で照合する', (a, b) => {
  const denominator = a * b;
  for (const op of ['+', '-', '*'] as const) {
    const expression = `((1d4-3)/${a})${op}((1d3-2)/${b})`;
    const scores: number[] = [];
    for (let x = -2; x <= 1; x++) {
      for (let y = -1; y <= 1; y++) {
        scores.push({ '+': x * b + y * a, '-': x * b - y * a, '*': x * y }[op]);
      }
    }
    const { distribution } = evaluate(expression);
    expect(Object.keys(distribution)).toHaveLength(new Set(scores).size);
    for (const score of new Set(scores)) {
      expect(distribution[score / denominator]).toBeCloseTo(scores.filter((s) => s === score).length / 12, 12);
    }
    for (const tenth of [-3, -2, 0, 2, 3]) {
      const below = scores.filter((s) => s * 10 <= tenth * denominator).length;
      const above = scores.filter((s) => s * 10 >= tenth * denominator).length;
      expect(evaluate(`${expression}<=${tenth / 10}`)).toMatchObject({ chance: expect.closeTo(below / 12, 12) });
      expect(evaluate(`${expression}>=${tenth / 10}`)).toMatchObject({ chance: expect.closeTo(above / 12, 12) });
    }
  }
});

test('等しい分数は一つの出目に集約し、同じ数値に丸められる異なる比較値は区別する', () => {
  const result = evaluate('1d3/10+1d3/10<=0.30000000000000000001');
  expect(result).toMatchObject({ chance: expect.closeTo(3 / 9, 12), target: { boundary: 0.3 } });
  expect(Object.keys(result.distribution)).toHaveLength(5);
  expect(result.distribution[0.3]).toBeCloseTo(2 / 9, 12);
  expect(evaluate('1d3/10+1d3/10>=0.30000000000000000001')).toMatchObject({
    chance: expect.closeTo(6 / 9, 12),
    target: { boundary: 0.4 },
  });
  expect(evaluate('1/3<=0.3333333333333333')).toMatchObject({ chance: 0 });
  expect(evaluate('1/3<=0.3333333333333334')).toMatchObject({ chance: 1 });
  expect(evaluate('(0-1)/3>=-0.3333333333333333')).toMatchObject({ chance: 0 });
  expect(evaluate('(0-1)/3>=-0.3333333333333334')).toMatchObject({ chance: 1 });
});

test('分母の異なる四則演算と負の定数による除算を通しても、等しい出目を区別しない', () => {
  expect(evaluate('((1d2/3+1/6)*(3/5))/(0-1/2)<=-0.6')).toMatchObject({
    chance: 1,
    distribution: { '-0.6': 0.5, '-1': 0.5 },
    range: { min: -1, max: -0.6 },
  });
  expect(evaluate('1/(1/10+2/10)>=3.3333333333333334')).toMatchObject({ chance: 0 });
  expect(diceExpecter('1/(1/10+2/10-3/10)')).toMatchObject({ success: false });
  expect(evaluate('1d6' + '/3*3'.repeat(1000))).toEqual(evaluate('1d6'));
});

test('安全な整数の上限を超えても、減算と乗算で出目を丸めない', () => {
  expect(evaluate('1d2+9007199254740993-9007199254740993')).toEqual(evaluate('1d2'));
  expect(evaluate('9007199254740993*2-18014398509481985')).toMatchObject({ mean: 1 });
  expect(evaluate('9007199254740993>=9007199254740993.1')).toMatchObject({ chance: 0 });
  expect(evaluate('1d2*9007199254740993+1d2*5<=9007199254741000')).toMatchObject({ chance: 0.25 });
});

test('同じ値を掛けてから割り戻すと元の分布に戻る', () => {
  expect(evaluate('(1d6*3+1d4*3)/3')).toEqual(evaluate('1d6+1d4'));
});

test('約分後に分子と分母が有限な数に収まる式だけを計算する', () => {
  const scale = '1' + '0'.repeat(308);
  const tiny = '0.' + '0'.repeat(307) + '1';
  expect(evaluate('1/' + scale + '>=' + tiny)).toMatchObject({ chance: 1 });
  expect(evaluate('1/' + scale + '*' + scale)).toMatchObject({ mean: 1 });
  expect(diceExpecter('1/' + scale + '/10')).toMatchObject({ success: false });
  expect(diceExpecter(scale + '*10')).toMatchObject({ success: false });
  expect(diceExpecter('1>=0.' + '0'.repeat(308) + '1')).toMatchObject({ success: false });
});

test('表示用の数値に変換できない分散や、区別できない出目を含む分布はエラーにする', () => {
  expect(diceExpecter('1d6*' + '1' + '0'.repeat(160))).toMatchObject({ success: false });
  expect(diceExpecter('1d2+9007199254740991')).toMatchObject({ success: false });
});

test('比較値の桁数は末尾の0を除き、約分後の分母が2の1023乗に収まる範囲で扱う', () => {
  const digits = (exponent: number) => (BigInt(5) ** BigInt(exponent)).toString().padStart(exponent, '0');
  expect(evaluate('0<=0.' + digits(1023))).toMatchObject({ chance: 1 });
  expect(diceExpecter('0<=0.' + digits(1024))).toMatchObject({ success: false });
  expect(evaluate('1/5>=0.2' + '0'.repeat(2000))).toMatchObject({ chance: 1 });
});

test.each([40, 120, 240, 400])('%i面の等確率な分布の両側2.5%ちょうどを区間に含める', (faces) => {
  const edge = faces / 40;
  expect(evaluate(`1d${faces}`).CI).toEqual({ min: edge, max: faces + 1 - edge });
});

test.each(['10d100', '100d100', '400d6'])('%s のすべての確率は非負で両端まで対称になる', (command) => {
  const probabilities = Object.values(evaluate(command).distribution);
  expect(probabilities.every((p) => p >= 0 && p <= 1)).toBe(true);
  expect(probabilities).toEqual(probabilities.toReversed());
});

test('400個の最大値と最小値でも確率が有限で、互いに鏡像になる', () => {
  const max = evaluate('400bd6');
  const min = evaluate('400pd6');
  expect(max.mean + min.mean).toBeCloseTo(7, 12);
  expect(min.variance).toBeCloseTo(max.variance, 12);
  expect(Object.values(max.distribution)).toEqual(Object.values(min.distribution).toReversed());
  expect(max.distribution[6]).toBeCloseTo(1 - (5 / 6) ** 400, 12);
  expect(max.distribution[1]).toBeGreaterThan(0);
});

test.each(['d', 'bd', 'pd'])('%s の確率、平均、分散、両側区間は全出目の列挙と一致する', (kind) => {
  for (let count = 1; count <= 4; count++) {
    for (let faces = 1; faces <= 6; faces++) {
      const outcomes = Array.from({ length: faces ** count }, (_, id) => {
        const dice = Array.from({ length: count }, (_, i) => (Math.floor(id / faces ** i) % faces) + 1);
        if (kind === 'bd') return Math.max(...dice);
        if (kind === 'pd') return Math.min(...dice);
        return dice.reduce((a, b) => a + b, 0);
      }).sort((a, b) => a - b);
      const n = outcomes.length;
      const mean = outcomes.reduce((a, b) => a + b, 0) / n;
      const variance = outcomes.reduce((s, x) => s + (x - mean) ** 2, 0) / n;
      const result = evaluate(`${count}${kind}${faces}`);
      const tail = Math.ceil(n / 40) - 1;
      expect(result.range).toEqual({ min: outcomes[0], max: outcomes.at(-1) });
      expect(result.CI).toEqual({ min: outcomes[tail], max: outcomes[n - 1 - tail] });
      expect(result.mean).toBeCloseTo(mean, 11);
      expect(result.variance).toBeCloseTo(variance, 11);
      expect(result.SD).toBeCloseTo(Math.sqrt(variance), 11);
      expect(Object.keys(result.distribution)).toHaveLength(new Set(outcomes).size);
      for (const x of new Set(outcomes)) {
        expect(result.distribution[x]).toBeCloseTo(outcomes.filter((y) => x === y).length / n, 12);
      }
    }
  }
});
