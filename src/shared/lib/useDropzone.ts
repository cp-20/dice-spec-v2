import type { ChangeEventHandler, DragEventHandler } from 'react';
import { useCallback, useState } from 'react';

type DropHandler = (files: File[]) => void;

export const useDropzone = <Target extends HTMLElement = HTMLElement>(dropHandler: DropHandler) => {
  const [isDraggedOver, setIsDraggedOver] = useState(false);

  const handleDrop: DragEventHandler<Target> = useCallback(
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDraggedOver(false);

      const files = Array.from(e.dataTransfer.files);
      if (files.length === 0) return;
      dropHandler(files);
    },
    [dropHandler],
  );

  const handleDragEnter: DragEventHandler<Target> = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggedOver(true);
  }, []);

  const handleDragLeave: DragEventHandler<Target> = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
    setIsDraggedOver(false);
  }, []);

  const handleDragOver: DragEventHandler<Target> = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleInputChange: ChangeEventHandler<HTMLInputElement & { files: FileList }> = useCallback(
    (e) => {
      const files = Array.from(e.currentTarget.files);
      // 同じファイルを修正して選び直したときにも change が発火するようにする。
      e.target.value = '';
      if (files.length === 0) return;

      dropHandler(files);
    },
    [dropHandler],
  );

  const containerProps = {
    onDrop: handleDrop,
    onDragEnter: handleDragEnter,
    onDragLeave: handleDragLeave,
    onDragOver: handleDragOver,
  };

  const inputProps = {
    type: 'file' as const,
    onChange: handleInputChange,
  };

  return { containerProps, inputProps, isDraggedOver };
};
