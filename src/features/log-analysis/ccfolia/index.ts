import { ALL_CHARACTER_ID, ALL_CHARACTER_NAME, type DiceResultForCharacter, type System } from '../model';
import { formatMessage } from './messageFormatter';
import { parseMessage, systemRules } from './messageParser';
import type { StructuredLog } from './structuredLog';
import { summarizeResults } from './summarizer';
import { formatLogTabName } from './tabName';

export type { System } from '@/features/log-analysis/model';

type Rolls = DiceResultForCharacter['results'];

// ログとゲームが変わるまで判定を再利用する。各集計では配列を作り直し、元の発言順に並べる。
export const prepareCcfoliaLog = (system: System, input: StructuredLog[]) => {
  const rows: { tab: string; character: string; roll: Rolls[number] }[] = [];
  for (const { message, tab, character } of input) {
    for (const line of formatMessage(message)) {
      const parsed = parseMessage(system, line);
      if (parsed) rows.push({ tab, character, roll: { ...parsed, fullStr: `${formatLogTabName(tab)} ${message}` } });
    }
  }

  // 判定がなければ空配列。先頭は全体集計、以降は有効な判定の初出順にキャラを並べる。
  return (tabs?: string[]): DiceResultForCharacter[] => {
    const selected = tabs && new Set(tabs);
    const all: Rolls = [];
    const byCharacter = new Map<string, Rolls>();
    for (const { tab, character, roll } of rows) {
      if (selected && !selected.has(tab)) continue;
      all.push(roll);
      const previous = byCharacter.get(character);
      if (previous) previous.push(roll);
      else byCharacter.set(character, [roll]);
    }
    if (!all.length) return [];

    const summarize = (id: string, name: string, results: Rolls) => ({
      id,
      name,
      results,
      summary: summarizeResults(results, systemRules[system].stats),
    });
    return [
      summarize(ALL_CHARACTER_ID, ALL_CHARACTER_NAME, all),
      ...Array.from(byCharacter, ([name, results]) => summarize(`character-${name}`, name, results)),
    ];
  };
};

export const analyzeCcfoliaLog = (system: System, input: StructuredLog[], tabs?: string[]) =>
  prepareCcfoliaLog(system, input)(tabs);
