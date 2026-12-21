import type { System, SystemMessageParser, SystemStats } from '@/features/log-analysis/model';

import { CoC6thParser, CoC6thSystemStats } from './cthulhu6th';
import { CoC7thParser, CoC7thSystemStats } from './cthulhu7th';
import { emokloreParser, emokloreSystemStats } from './emoklore';
import { nechronicaParser, nechronicaSystemStats } from './nechronica';
import { shinobigamiParser, shinobigamiSystemStats } from './shinobigami';
import { swordWorld25Parser, swordWorld25SystemStats } from './swordWorld25';

export type {
  MessageParserResult,
  SystemMessageParser,
  SystemMessageParserResult,
  SystemStats,
} from '@/features/log-analysis/model';

export const systemRules: Record<System, { parse: SystemMessageParser; stats: SystemStats }> = {
  emoklore: { parse: emokloreParser, stats: emokloreSystemStats },
  CoC6th: { parse: CoC6thParser, stats: CoC6thSystemStats },
  CoC7th: { parse: CoC7thParser, stats: CoC7thSystemStats },
  shinobigami: { parse: shinobigamiParser, stats: shinobigamiSystemStats },
  nechronica: { parse: nechronicaParser, stats: nechronicaSystemStats },
  'SwordWorld2.5': { parse: swordWorld25Parser, stats: swordWorld25SystemStats },
};

export const parseMessage = (system: System, message: string) => {
  const { parse, stats } = systemRules[system];
  const result = parse(message);
  if (!result || !Number.isSafeInteger(result.target)) return null;
  const { pivots, evaluations } = stats;
  if (result.results.some((value) => !Number.isInteger(value) || value < pivots[0] || value >= pivots.at(-1)!))
    return null;
  const evaluationStatus =
    result.evaluation === '' ? 'other' : evaluations.find(({ label }) => label === result.evaluation)?.status;
  if (!evaluationStatus) return null;
  return { ...result, evaluationStatus };
};
