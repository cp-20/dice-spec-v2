export const MAX_DISPLAY_NAME_LENGTH = 100;
export const DEFAULT_DISPLAY_NAME = 'ユーザー';

// 新規保存時だけ長さも検証する。絵文字などのサロゲートペアは1文字と数える。
export const normalizeDisplayName = (value: string) => {
  const name = value.trim();
  return name && Array.from(name).length <= MAX_DISPLAY_NAME_LENGTH ? name : null;
};

export const formatDisplayName = (name: string) => name.trim() || DEFAULT_DISPLAY_NAME;
