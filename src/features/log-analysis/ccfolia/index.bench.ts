import assert from 'node:assert/strict';

import { bench, run } from 'mitata';

import { detectSystem } from './detector';
import log from './fixtures/new.json' with { type: 'json' };
import { analyzeCcfoliaLog, prepareCcfoliaLog } from './index';
import { parseJsonLog } from './jsonParser';
import { mergeStructuredLogs } from './structuredLog';

// ファイルの復号とJSONの読み取りを除いて、判別、最初の集計、タブ変更を個別に測る。
const sample = parseJsonLog(JSON.stringify(log));
const logs = Array.from({ length: 20_000 }, (_, i) => ({ ...sample[i % sample.length], createdAt: i }));
const system = detectSystem(logs);
assert.equal(system, 'CoC7th');
const summarize = prepareCcfoliaLog(system, logs);
assert.equal(summarize()[0].summary.diceRollCount, logs.length);
assert.equal(summarize(['[main]'])[0].summary.diceRollCount, logs.length / 2);
assert.equal(mergeStructuredLogs([logs, logs]).duplicateCount, logs.length);

bench('2万件のゲーム判別', () => void detectSystem(logs));
bench('2万件の初回集計', () => void analyzeCcfoliaLog(system, logs));
bench('2万件から1万件に絞り込み', () => void summarize(['[main]']));
bench('2万件が重複した2ファイルの結合', () => void mergeStructuredLogs([logs, logs]));

await run();
