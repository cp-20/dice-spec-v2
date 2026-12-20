'use client';

import { IconUpload, IconX } from '@tabler/icons-react';
import { type FC, useCallback, useRef } from 'react';

import { MAX_LOG_FILE_BYTES, type LogImportErrorCode } from '@/features/log-analysis/ccfolia/importLogFile';
import { Button } from '@/shared/components/ui/button';
import { toast } from '@/shared/components/ui/use-toast';
import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';
import { useDropzone } from '@/shared/lib/useDropzone';

import { useLogFiles } from './hooks/useLogAnalysis';

const enter =
  'motion-safe:transition-[opacity,translate] motion-safe:duration-200 motion-safe:starting:opacity-0 motion-safe:starting:-translate-y-1';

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
        type="file"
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
          className="h-fit min-h-20 w-full place-content-center whitespace-normal wrap-anywhere p-4"
          {...containerProps}
          disabled={isImporting}
          aria-busy={isImporting}
        >
          {isDraggedOver ? (
            <span className={enter} key="drag-over">
              離してアップロード
            </span>
          ) : (
            <span className={`flex min-w-0 flex-wrap justify-center items-center gap-2 ${enter}`} key="content">
              <IconUpload className="shrink-0" />
              <span>クリックしてアップロード、あるいはドラッグアンドドロップしてアップロード</span>
            </span>
          )}
        </Button>
      ) : (
        <div
          className="flex min-h-20 w-full flex-wrap items-center justify-between gap-3 rounded-md border border-input bg-background p-4 text-sm shadow-xs"
          {...containerProps}
          aria-busy={isImporting}
        >
          <div className={`inline-flex flex-wrap items-center gap-2 ${enter}`}>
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
