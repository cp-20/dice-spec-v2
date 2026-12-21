import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';

// clearStorage() は既定バケット直下のファイルだけを削除する。アプリが使うバケットの階層も空にする。
export const clearStorage = async (environment: RulesTestEnvironment, bucket: string) => {
  if (!environment.projectId.startsWith('demo-') || !environment.emulators.storage)
    throw new Error('Storage Emulator 専用です');
  await environment.withSecurityRulesDisabled(async (context) => {
    const root = context.storage(bucket).ref();
    const clear = async (directory: typeof root): Promise<void> => {
      const { items, prefixes } = await directory.listAll();
      await Promise.all([...items.map((item) => item.delete()), ...prefixes.map(clear)]);
    };
    await clear(root);
  });
};
