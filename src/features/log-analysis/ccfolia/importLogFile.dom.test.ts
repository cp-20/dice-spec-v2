import { strToU8, zipSync } from 'fflate';

import { detectSystem } from './detector';
import newHtml from './fixtures/new.html?raw';
import json from './fixtures/new.json?raw';
import oldHtml from './fixtures/old.html?raw';
import { parseHtmlLog } from './htmlParser';
import { importLogFile } from './importLogFile';
import { analyzeCcfoliaLog } from './index';
import { parseJsonLog } from './jsonParser';
import { mergeStructuredLogs } from './structuredLog';

const archive = (entries: Record<string, string>) =>
  new File(
    [zipSync(Object.fromEntries(Object.entries(entries).map(([name, content]) => [name, strToU8(content)])))],
    'session.zip',
  );

// v1.37.3の公式出力テンプレートに合わせ、画像・編集表示・本文・結果を別要素にしている。
// https://docs.ccfolia.com/update/v1.37
// https://docs.ccfolia.com/developer-api/message-logs-json
for (const [name, content] of [
  ['old.html', oldHtml],
  ['new.html', newHtml],
  ['new.json', json],
] as const) {
  test(`${name}から同じ判定・技能・集計結果を取得する`, async () => {
    const { logs } = await importLogFile(new File([content], name));
    expect(detectSystem(logs)).toBe('CoC7th');
    const all = analyzeCcfoliaLog('CoC7th', logs)[0]!;
    expect(all.summary.diceRollCount).toBe(2);
    expect(all.summary.successRate).toBe(50);
    expect(all.results.map((r) => r.skillName)).toEqual(['聞き耳', '図書館']);
    expect(analyzeCcfoliaLog('CoC7th', logs, ['[info]'])[0]!.summary.diceRollCount).toBe(1);
    expect(logs).toHaveLength(2);
    expect(logs[0]!.message).not.toContain('編集済');
  });
}

test('HTML ZIPは全タブの分割ファイルだけを読み込む', async () => {
  const doc = new DOMParser().parseFromString(newHtml, 'text/html');
  const channelHtml = (index: number) =>
    `<main class="message-list"><h1 class="log-title">卓 [タブ]</h1>${doc.querySelectorAll('article')[index]!.outerHTML}</main>`;
  const result = await importLogFile(
    archive({
      '卓[すべて]_1.html': channelHtml(0),
      '卓[すべて]_2.html': channelHtml(1),
      '卓[メイン].html': channelHtml(0),
      '卓[情報].html': channelHtml(1),
      '__MACOSX/._log.html': 'metadata',
      'image.png': 'unused',
    }),
  );
  expect(result.logs).toHaveLength(2);
  expect(result.duplicateCount).toBe(0);
});

test('旧HTML ZIPも「すべて」があれば各タブを読み込まない', async () => {
  const result = await importLogFile(
    archive({
      '卓[すべて].html': oldHtml,
      '卓[メイン].html': oldHtml,
      '卓[情報].html': 'invalid',
    }),
  );
  expect(result.logs).toEqual(parseHtmlLog(oldHtml));
});

test('「すべて」がなければ各タブを読み込む', async () => {
  const result = await importLogFile(archive({ '卓[メイン].html': oldHtml, '卓[情報].html': oldHtml }));
  expect(result.logs).toEqual([...parseHtmlLog(oldHtml), ...parseHtmlLog(oldHtml)]);
});

test('分割JSON ZIPと旧HTML ZIPを読み込む', async () => {
  const { messages } = JSON.parse(json);
  const result = await importLogFile(
    archive({
      'session_log_1.json': JSON.stringify({ messages: [messages[0]] }),
      'session_log_2.json': JSON.stringify({ messages: [messages[1]] }),
    }),
  );
  expect(result.logs).toEqual(parseJsonLog(json));
  expect((await importLogFile(archive({ 'old.html': oldHtml }))).logs).toEqual(parseHtmlLog(oldHtml));
});

test('新HTMLとJSONの重複を除き、同一ファイル内の繰り返しと異なる日時の同じ出目を残す', () => {
  const logs = parseJsonLog(json);
  const log = logs[0]!;
  const repeated = [log, log, { ...log, createdAt: log.createdAt! + 1 }];
  expect(mergeStructuredLogs([parseHtmlLog(newHtml), logs])).toMatchObject({ logs, duplicateCount: 2 });
  expect(mergeStructuredLogs([repeated])).toEqual({ logs: repeated, duplicateCount: 0 });
  const merged = mergeStructuredLogs([repeated, repeated]);
  expect(merged.logs).toHaveLength(3);
  expect(merged.duplicateCount).toBe(3);
});

test('タブ別HTMLはタイトルから独自タブ名を読み、システム発言と改行を扱う', () => {
  const html = `<main class="message-list"><h1 class="log-title">卓 [相談]</h1>
    <article class="message" data-channel="custom-id"><span class="speaker">探索者</span><div class="message-text">1行目\n2行目 &lt;test&gt;</div></article>
    <article class="message system" data-channel="main"><div class="message-text">HP : 10 → 9</div></article></main>`;
  expect(parseHtmlLog(html)).toMatchObject([
    { tab: '[相談]', message: '1行目\n2行目 <test>' },
    { character: 'system', message: 'HP : 10 → 9' },
  ]);
});

test('JSONの秒タイムスタンプ、通常発言、シークレット連続ロールを処理する', () => {
  const message = JSON.parse(json).messages[0];
  const logs = parseJsonLog(
    JSON.stringify({
      messages: [
        { ...message, createdAt: 1788754800, text: '会話', extend: {} },
        {
          ...message,
          text: 'sx2 CC<=70 【聞き耳】',
          extend: {
            roll: {
              secret: true,
              result:
                '#1 (1D100<=70) ボーナス・ペナルティダイス[0] ＞ 20 ＞ 20 ＞ ハード成功\n#2 (1D100<=70) ボーナス・ペナルティダイス[0] ＞ 80 ＞ 80 ＞ 失敗',
            },
          },
        },
      ],
    }),
  );
  expect(logs[0]!.createdAt).toBe(1788754800000);
  expect(detectSystem(logs)).toBe('CoC7th');
  expect(analyzeCcfoliaLog('CoC7th', logs)[0]!.summary.diceRollCount).toBe(2);
});

for (const [file, code] of [
  [new File(['x'], 'notes.txt'), 'unsupported'],
  [new File(['x'], 'broken.json'), 'invalid'],
  [new File(['{"messages":[{}]}'], 'broken.json'), 'invalid'],
  [new File(['<p>not a log</p>'], 'broken.html'), 'invalid'],
  [new File(['broken zip'], 'broken.zip'), 'invalid'],
  [new File(['{"messages":[]}'], 'empty.json'), 'empty'],
  [archive({ 'readme.txt': 'empty archive' }), 'empty'],
  [archive({ 'good.html': oldHtml, 'bad.json': '{}' }), 'invalid'],
] as const) {
  test(`${file.name}の${code}エラーを通知する`, async () => {
    await expect(importLogFile(file)).rejects.toMatchObject({ code });
  });
}

test('ファイルは上限と同じバイト数まで読み込める', async () => {
  const file = new File([json], 'log.json');
  await expect(importLogFile(file, { maxBytes: file.size })).resolves.toMatchObject({ name: 'log.json' });
  await expect(importLogFile(file, { maxBytes: file.size - 1 })).rejects.toMatchObject({ code: 'too-large' });
});

test('ZIPは読み込むログの展開後の合計で上限を判定する', async () => {
  const log = json + ' '.repeat(1024);
  const file = archive({ 'first.json': log, 'second.json': log, '.hidden.json': log, 'note.txt': log });
  const total = strToU8(log).length * 2;
  expect(file.size).toBeLessThan(total);
  await expect(importLogFile(file, { maxBytes: total })).resolves.toMatchObject({ name: 'session.zip' });
  await expect(importLogFile(file, { maxBytes: total - 1 })).rejects.toMatchObject({ code: 'too-large' });
});

test.each([
  '<html><body>文章</body></html>',
  '<article class="message" data-channel="main"><div class="message-text">発言</div></article>',
  '<article class="message system"><div class="message-text">HP更新</div></article>',
  '<article class="message system" data-channel="main"></article>',
  '<article class="message system" data-channel="main"><time datetime="不明"></time><div class="message-text">状態</div></article>',
])('HTMLの要素や時刻が壊れたファイルは判定の集計前に拒否する %#', async (source) => {
  const html = source.startsWith('<html>') ? source : `<main class="message-list">${source}</main>`;
  await expect(importLogFile(new File([html], 'bad.html'))).rejects.toMatchObject({ code: 'invalid' });
});

test('空の発言者名と独自タブ名の欠落は代替名で補い、独自タブを標準タブと取り違えない', () => {
  const original = JSON.parse(json).messages[0];
  const message = { ...original, name: '', channel: '独自ID', channelName: '' };
  expect(parseJsonLog(JSON.stringify({ messages: [message] }))[0]).toMatchObject({
    character: 'noname',
    tab: '[独自ID]',
  });
  expect(
    parseHtmlLog(
      '<main class="message-list"><article class="message system" data-channel="独自ID"><div class="message-text">変更</div></article></main>',
    )[0]!.tab,
  ).toBe('[独自ID]');
  expect(parseHtmlLog('<p><span>[constructor]</span><span>人</span><span>本文</span></p>')[0]!.tab).toBe(
    '[constructor]',
  );
});
