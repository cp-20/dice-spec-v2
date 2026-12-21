import { integrationProjectId } from '../../src/test/firebaseConfig.ts';

// emulators:exec はシェルで1個のコマンドを実行する。検索語をコマンドに埋め込まず、引数のまま Vitest に渡す。
if (process.argv[2] === '--inside-emulators') {
  const { createCLI } = await import('vitest/node');
  const args = JSON.parse(process.env.DICE_SPEC_VITEST_ARGS);
  delete process.env.DICE_SPEC_VITEST_ARGS;
  createCLI().parse([process.execPath, 'vitest', 'run', ...args]);
} else {
  process.env.DICE_SPEC_VITEST_ARGS = JSON.stringify(process.argv.slice(2));
  process.argv.splice(
    2,
    Infinity,
    'emulators:exec',
    '--only',
    'auth,firestore,storage',
    '--project',
    integrationProjectId,
    '--config',
    'firebase/firebase-integration.json',
    'node firebase/test/vitest.mjs --inside-emulators',
  );
  await import('./emulator-cli.mjs');
}
