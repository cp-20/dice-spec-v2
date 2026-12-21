import { type ChildProcess, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import net from 'node:net';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setLogLevel, writeBatch } from 'firebase/firestore';

import { testBucket, testProjectId } from '@/test/firebaseConfig';

import { emulators } from '../firebase.json';
import { clearStorage } from './clear-storage';

if (process.env.NODE_ENV === 'production') throw new Error('Firebase Rules テストは production 環境では実行できません');
const FIRESTORE_EMULATOR = { name: 'Firestore', ...emulators.firestore } as const;
const STORAGE_EMULATOR = {
  name: 'Storage',
  host: emulators.storage.host,
  port: Number(process.env.TEST_FIREBASE_STORAGE_EMULATOR_PORT ?? emulators.storage.port),
} as const;

export const STORAGE_BUCKET = `gs://${testBucket}`;

export type TestFirestore = ReturnType<ReturnType<RulesTestEnvironment['authenticatedContext']>['firestore']>;
export type SeedDocument = { path: string; data: Record<string, unknown> };

vi.setConfig({ hookTimeout: 60_000, testTimeout: 60_000 });

// エミュレータが閉じた keep-alive 接続を Node の fetch が再利用すると、データの初期化が
// 「fetch failed (other side closed)」で失敗し、無関係なテストが落ちる。
// 初期化は冪等なので、接続エラーに限って1回だけやり直す。エミュレータが停止していれば再試行も失敗する。
const retryOnConnectionError = async (operation: () => Promise<void>) => {
  try {
    await operation();
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    await operation();
  }
};

const isPortOpen = (host: string, port: number): Promise<boolean> =>
  new Promise((resolvePromise) => {
    const socket = net.createConnection({ host, port });
    const finish = (isOpen: boolean) => {
      socket.removeAllListeners();
      socket.destroy();
      resolvePromise(isOpen);
    };

    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
    socket.setTimeout(500);
    socket.once('timeout', () => finish(false));
  });

const waitForPortOpen = async (host: string, port: number, timeoutMs: number) => {
  const start = Date.now();

  while (Date.now() - start < timeoutMs) {
    if (await isPortOpen(host, port)) return;
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 200));
  }

  throw new Error(`Emulator の起動待機がタイムアウトしました: ${host}:${port}`);
};

const waitForEmulator = async (
  processRef: ChildProcess,
  emulator: typeof FIRESTORE_EMULATOR | typeof STORAGE_EMULATOR,
) => {
  await new Promise<void>((resolvePromise, rejectPromise) => {
    const cleanup = () => {
      processRef.off('error', onError);
      processRef.off('exit', onExit);
    };
    const resolveWait = () => {
      cleanup();
      resolvePromise();
    };
    const rejectWait = (error: unknown) => {
      cleanup();
      rejectPromise(error);
    };
    const onError = (error: Error) => {
      rejectWait(new Error(`Firebase Emulator CLI の起動に失敗しました: ${emulator.name}`, { cause: error }));
    };
    const onExit = (code: number | null, signal: NodeJS.Signals | null) => {
      rejectWait(
        new Error(
          `${emulator.name} Emulator の準備前に CLI が終了しました (code=${String(code)}, signal=${String(signal)})`,
        ),
      );
    };

    if (processRef.exitCode !== null || processRef.signalCode !== null) {
      onExit(processRef.exitCode, processRef.signalCode);
      return;
    }

    processRef.once('error', onError);
    processRef.once('exit', onExit);
    void waitForPortOpen(emulator.host, emulator.port, 30_000).then(resolveWait, rejectWait);
  });
};

const stopEmulator = async (processRef: ChildProcess) => {
  if (processRef.pid === undefined || processRef.exitCode !== null || processRef.signalCode !== null) return;

  processRef.kill('SIGINT');
  await new Promise<void>((resolvePromise, rejectPromise) => {
    const timer = setTimeout(() => {
      processRef.kill('SIGKILL');
      resolvePromise();
    }, 5_000);

    processRef.once('exit', () => {
      clearTimeout(timer);
      resolvePromise();
    });
    processRef.once('error', (error) => {
      clearTimeout(timer);
      rejectPromise(error);
    });
  });
};

export const setupRulesTestEnvironment = () => {
  let testEnv: RulesTestEnvironment | undefined;
  let emulatorProcess: ChildProcess | undefined;
  let startedByTest = false;

  const environment = () => {
    if (!testEnv) throw new Error('RulesTestEnvironment が初期化されていません');
    return testEnv;
  };

  beforeAll(async () => {
    setLogLevel('silent');

    const emulatorStates = await Promise.all(
      [FIRESTORE_EMULATOR, STORAGE_EMULATOR].map(async (emulator) => ({
        emulator,
        running: await isPortOpen(emulator.host, emulator.port),
      })),
    );
    const missingEmulators = emulatorStates.filter(({ running }) => !running).map(({ emulator }) => emulator);

    if (missingEmulators.length > 0) {
      emulatorProcess = spawn(
        process.execPath,
        [
          fileURLToPath(new URL('./emulator-cli.mjs', import.meta.url)),
          'emulators:start',
          '--only',
          missingEmulators.map(({ name }) => name.toLowerCase()).join(','),
          '--project',
          testProjectId,
          '--config',
          'firebase/firebase.json',
        ],
        { cwd: process.cwd(), stdio: 'inherit' },
      );
      startedByTest = true;

      try {
        await Promise.all(missingEmulators.map((emulator) => waitForEmulator(emulatorProcess!, emulator)));
      } catch (error) {
        await stopEmulator(emulatorProcess);
        emulatorProcess = undefined;
        startedByTest = false;
        throw error;
      }
    }

    testEnv = await initializeTestEnvironment({
      projectId: testProjectId,
      firestore: {
        host: FIRESTORE_EMULATOR.host,
        port: FIRESTORE_EMULATOR.port,
        rules: readFileSync(resolve(process.cwd(), 'firebase/firestore.rules'), 'utf8'),
      },
      storage: {
        host: STORAGE_EMULATOR.host,
        port: STORAGE_EMULATOR.port,
        rules: readFileSync(resolve(process.cwd(), 'firebase/storage.rules'), 'utf8'),
      },
    });
  });

  afterEach(async () => {
    if (!testEnv) return;
    await Promise.all([
      retryOnConnectionError(() => testEnv!.clearFirestore()),
      retryOnConnectionError(() => clearStorage(testEnv!, STORAGE_BUCKET)),
    ]);
  });

  afterAll(async () => {
    await testEnv?.cleanup();
    if (startedByTest && emulatorProcess) await stopEmulator(emulatorProcess);
  });

  return {
    firestore: (uid: string) => environment().authenticatedContext(uid).firestore(),
    anonymousFirestore: () => environment().unauthenticatedContext().firestore(),
    storage: (uid: string) => environment().authenticatedContext(uid).storage(STORAGE_BUCKET),
    anonymousStorage: () => environment().unauthenticatedContext().storage(STORAGE_BUCKET),
    seedFirestore: async (...documents: SeedDocument[]) => {
      await environment().withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        const batch = writeBatch(db);
        for (const document of documents) batch.set(doc(db, document.path), document.data);
        await batch.commit();
      });
    },
  };
};

export type RulesTestHarness = ReturnType<typeof setupRulesTestEnvironment>;
