'use client';

import { IconUpload, IconX } from '@tabler/icons-react';
import { type FC, useCallback, useRef } from 'react';

import { MAX_LOG_FILE_BYTES, type LogImportErrorCode } from '@/features/log-analysis/ccfolia/importLogFile';
import { Button } from '@/shared/components/ui/button';
import { toast } from '@/shared/components/ui/use-toast';
import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';
import { useDropzone } from '@/shared/lib/useDropzone';

import { useLogFiles } from './hooks/useLogAnalysis';

const uploadErrors: Record<LogImportErrorCode, string> = {
  unsupported: 'HTML・JSON・ZIPのログファイルを選択してください。',
  invalid: 'ログの形式を読み取れませんでした。ココフォリアから出力し直してください。',
  empty: '解析できるログが含まれていません。',
  'too-large': `${MAX_LOG_FILE_BYTES / 1024 ** 2}MiBを超えています。ログを分割するか、ZIP内のファイルを個別に選択してください。`,
  'zip-unavailable': 'ZIPの展開機能を取得できませんでした。端末でZIPを展開してHTMLかJSONを選択してください。',
  read: 'ファイルを読み込めませんでした。もう一度選択してください。',
};

export const UploadLogFileButton: FC = () => {
  const inputRef = useRef<HTMLInputElement>(null);
  const { logFiles, isImporting, importFiles, clearLogs } = useLogFiles();

  const dropHandler = useCallback(
    async (files: File[]) => {
      const failures = await importFiles(files);
      if (failures === null) return;
      if (failures.length > 0) {
        toast({
          title: '読み込めなかったログがあります',
          description: failures.map(({ name, code }) => `${name}: ${uploadErrors[code]}`).join('\n'),
          variant: 'destructive',
        });
      }
      sendGoogleAnalyticsEvent('upload_log', { file_count: files.length - failures.length });
    },
    [importFiles],
  );

  const { containerProps, inputProps, isDraggedOver } = useDropzone(dropHandler);

  const openFilePicker = () => inputRef.current?.click();
  return (
    <>
      <input
        id="log-file-uploader"
        accept=".html,.htm,.json,.zip"
        multiple
        hidden
        ref={inputRef}
        disabled={isImporting}
        {...inputProps}
      />
      {logFiles.length === 0 ? (
        <Button
          type="button"
          variant="outline"
          onClick={openFilePicker}
          data-dragging={isDraggedOver}
          className="grid h-fit min-h-20 w-full place-items-center whitespace-normal wrap-anywhere p-4 data-[dragging=true]:border-slate-500 data-[dragging=true]:bg-slate-100"
          {...containerProps}
          disabled={isImporting}
          aria-busy={isImporting}
        >
          <span
            aria-hidden={isDraggedOver}
            className="col-start-1 row-start-1 flex min-w-0 flex-wrap items-center justify-center gap-2 aria-hidden:invisible"
          >
            <IconUpload className="shrink-0" />
            <span>クリックしてアップロード、あるいはドラッグアンドドロップしてアップロード</span>
          </span>
          {isDraggedOver && <span className="col-start-1 row-start-1">離してアップロード</span>}
        </Button>
      ) : (
        <div
          data-dragging={isDraggedOver}
          className="flex min-h-20 w-full flex-wrap items-center justify-between gap-3 rounded-md border border-input bg-background p-4 text-sm shadow-xs transition-colors duration-100 data-[dragging=true]:border-slate-500 data-[dragging=true]:bg-slate-100"
          {...containerProps}
          aria-busy={isImporting}
        >
          <div className="inline-flex flex-wrap items-center gap-2">
            <span>現在選択されているファイル: </span>
            <div className="inline-flex flex-wrap gap-2">
              {logFiles.map((file, index) => (
                <span className="wrap-anywhere rounded-sm bg-muted px-2 py-1 font-bold" key={`${file.name}-${index}`}>
                  {file.name}
                </span>
              ))}
            </div>
          </div>
          <div className="flex max-w-full flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-auto whitespace-normal wrap-anywhere py-2"
              onClick={openFilePicker}
              disabled={isImporting}
            >
              <IconUpload size="18" />
              <span>ログを追加</span>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={clearLogs}
              disabled={isImporting}
              aria-label="選択したログを削除"
            >
              <IconX />
            </Button>
          </div>
        </div>
      )}
    </>
  );
};
