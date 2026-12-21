export type StructuredLog = {
  color: string | null;
  tab: string;
  character: string;
  message: string;
  channel?: string;
  createdAt?: number;
};

export const logTab = (channel: string, name: string) =>
  `[${['main', 'info', 'other'].includes(channel) ? channel : name || channel}]`;

export const mergeStructuredLogs = (sources: StructuredLog[][]) => {
  // 同じファイル内の重複は意図した発言として残す。1件なら照合表も不要。
  if (sources.length === 1) return { logs: sources[0], duplicateCount: 0 };
  const logs: StructuredLog[] = [];
  const seen = new Map<number | string, { first: StructuredLog; file: number; count: number; max: number }>();
  let duplicateCount = 0;
  for (const [file, source] of sources.entries()) {
    for (const log of source) {
      if (log.createdAt === undefined) {
        logs.push(log);
        continue;
      }
      // 通常は時刻で照合できる。同時刻に別の発言があるときだけ、区切り文字を含む本文も区別できるキーを作る。
      let key: number | string = log.createdAt;
      let entry = seen.get(key);
      const first = entry?.first;
      if (
        first &&
        (first.channel !== log.channel || first.character !== log.character || first.message !== log.message)
      ) {
        key = JSON.stringify([log.createdAt, log.channel, log.character, log.message]);
        entry = seen.get(key);
      }
      if (!entry) {
        entry = { first: log, file, count: 0, max: 0 };
        seen.set(key, entry);
      }
      if (entry.file !== file) {
        entry.file = file;
        entry.count = 0;
      }
      // 同じ発言を最も多く含むファイルの回数まで残す。
      if (++entry.count <= entry.max) duplicateCount++;
      else {
        entry.max = entry.count;
        logs.push(log);
      }
    }
  }
  return { logs, duplicateCount };
};
