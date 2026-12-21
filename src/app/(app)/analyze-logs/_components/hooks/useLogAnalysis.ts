import { atom, useAtom, useAtomValue, useSetAtom } from 'jotai';
import { withAtomEffect } from 'jotai-effect';
import { useCallback } from 'react';

import { prepareCcfoliaLog } from '@/features/log-analysis/ccfolia';
import { detectSystem } from '@/features/log-analysis/ccfolia/detector';
import {
  importLogFile,
  LogImportError,
  type ImportedLogFile,
  type LogImportErrorCode,
} from '@/features/log-analysis/ccfolia/importLogFile';
import { mergeStructuredLogs } from '@/features/log-analysis/ccfolia/structuredLog';
import type { DiceResultForCharacter, System } from '@/features/log-analysis/model';
import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';
import { round } from '@/shared/lib/round';

import { createCharacterSelection } from '../characterSelection';
import { ALL_CHARACTER_ID } from '../constants';

const logFilesAtom = atom<ImportedLogFile[]>([]);
const logSessionAtom = atom(0);
const importingLogsAtom = atom(false);
const mergedLogsAtom = atom((get) => mergeStructuredLogs(get(logFilesAtom).map(({ logs }) => logs)));
const importLogsAtom = atom(null, async (get, set, files: File[]) => {
  if (get(importingLogsAtom)) return null;
  const session = get(logSessionAtom);
  set(importingLogsAtom, true);
  const errors: { name: string; code: LogImportErrorCode }[] = [];
  const importedFiles: ImportedLogFile[] = [];
  try {
    for (const file of files) {
      try {
        const imported = await importLogFile(file);
        importedFiles.push(imported);
      } catch (error) {
        errors.push({ name: file.name, code: error instanceof LogImportError ? error.code : 'read' });
      }
      // 全消去前に始めた取込は、次の一覧にもエラー通知にも反映しない。
      if (get(logSessionAtom) !== session) return null;
    }
    if (importedFiles.length > 0) {
      set(logFilesAtom, (previous) => [...previous, ...importedFiles]);
    }
  } finally {
    if (get(logSessionAtom) === session) set(importingLogsAtom, false);
  }
  return errors;
});

// 除外したタブだけを記録すれば、ファイルを追加しても新しいタブは選択済みになる。
const excludedTabsAtom = atom<string[]>([]);

const logTabOptionsAtom = atom((get) => Array.from(new Set(get(mergedLogsAtom).logs.map(({ tab }) => tab))));
const enabledTabsAtom = atom((get) => {
  const tabs = get(logTabOptionsAtom);
  const excluded = new Set(get(excludedTabsAtom));
  return tabs.filter((tab) => !excluded.has(tab));
});
const detectedSystemAtom = atom((get) => detectSystem(get(mergedLogsAtom).logs));

// ユーザーが選んだシステムは、ログを追加しても自動判定で上書きしない。ログを消すまで保持する。
const selectedSystemAtom = atom<System | null>(null);
const logAnalysisSystemAtom = atom(
  (get) => get(selectedSystemAtom) ?? get(detectedSystemAtom),
  (_get, set, system: System | null) => set(selectedSystemAtom, system),
);

type LogAnalysisResult =
  | { type: 'success'; results: DiceResultForCharacter[]; system: System }
  | { type: 'error' }
  | null;

const preparedLogAtom = atom((get) => {
  const system = get(logAnalysisSystemAtom);
  return system && { system, summarize: prepareCcfoliaLog(system, get(mergedLogsAtom).logs) };
});

const analyzedResultAtom = atom<LogAnalysisResult>((get) => {
  const tabs = get(enabledTabsAtom);
  if (tabs.length === 0) return null;
  const prepared = get(preparedLogAtom);
  if (!prepared) return null;
  const results = prepared.summarize(tabs);
  return results.length ? { type: 'success', results, system: prepared.system } : { type: 'error' };
});

// 集計が一度でも成功したら、絞り込みが0件になっても保存欄は全消去まで残す。
const showAnalysisSavePanelAtom = atom(false);
export const useShowAnalysisSavePanel = () => useAtomValue(showAnalysisSavePanelAtom);

// 解析結果を読む箇所の数に関わらず、結果が変わるたびに1回だけ計測する。
const logAnalysisResultAtom = withAtomEffect(analyzedResultAtom, (get, set) => {
  const result = get(analyzedResultAtom);
  if (result === null) return;

  if (result.type === 'error') {
    sendGoogleAnalyticsEvent('analyzeLogsError');
    return;
  }

  set(showAnalysisSavePanelAtom, true);
  const {
    system,
    results: [allResult],
  } = result;

  const { average, deviationScore, successRate, diceRollCount } = allResult.summary;
  sendGoogleAnalyticsEvent('analyzeLogs', [
    system,
    `${round(average, 3)}`,
    `${round(deviationScore, 3)}`,
    `${round(successRate, 3)}`,
    `${diceRollCount}`,
  ]);
});

const { selectedResultAtom, selectedCharacterIdAtom } = createCharacterSelection((get) => {
  const analysis = get(logAnalysisResultAtom);
  return analysis?.type === 'success' ? analysis.results : undefined;
});
export const useCharacterLogAnalysis = () => useAtomValue(selectedResultAtom);

export const useCharacterSelect = () => ({
  character: useAtomValue(selectedCharacterIdAtom),
  selectCharacter: useSetAtom(selectedCharacterIdAtom),
});

const clearLogsAtom = atom(null, (_get, set) => {
  set(logSessionAtom, (id) => id + 1);
  set(importingLogsAtom, false);
  set(logFilesAtom, []);
  set(showAnalysisSavePanelAtom, false);
  set(excludedTabsAtom, []);
  set(selectedSystemAtom, null);
  set(selectedCharacterIdAtom, ALL_CHARACTER_ID);
});

export const useLogFiles = () => {
  const logFiles = useAtomValue(logFilesAtom);
  const sessionId = useAtomValue(logSessionAtom);
  const isImporting = useAtomValue(importingLogsAtom);
  const importFiles = useSetAtom(importLogsAtom);
  const clearLogs = useSetAtom(clearLogsAtom);
  return {
    logFiles,
    sessionId,
    isImporting,
    importFiles,
    clearLogs,
  };
};

export const useLogTabSelect = () => {
  const tabs = useAtomValue(logTabOptionsAtom);
  const enabledTabs = useAtomValue(enabledTabsAtom);
  const setExcluded = useSetAtom(excludedTabsAtom);

  const toggleTab = useCallback(
    (tab: string) => {
      setExcluded((excluded) =>
        excluded.includes(tab) ? excluded.filter((item) => item !== tab) : [...excluded, tab],
      );
    },
    [setExcluded],
  );

  const setAllTabsSelected = useCallback((checked: boolean) => setExcluded(checked ? [] : tabs), [setExcluded, tabs]);

  return {
    tabs,
    enabledTabs,
    toggleTab,
    setAllTabsSelected,
  };
};

export const useLogAnalysis = () => {
  const result = useAtomValue(logAnalysisResultAtom);
  const system = useAtomValue(logAnalysisSystemAtom);

  return {
    result,
    system,
  };
};

export const useLogAnalysisSystem = () => {
  const [system, setSystem] = useAtom(logAnalysisSystemAtom);

  return {
    system,
    changeSystem: (system: System | null) => setSystem(system),
  };
};
