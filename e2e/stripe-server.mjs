import { spawn } from 'node:child_process';
import { once } from 'node:events';

import firebaseConfig from '../firebase/firebase-stripe-e2e.json' with { type: 'json' };
import { createFirestoreAdminProxy } from '../firebase/test/firestore-admin.mjs';
import { appUrl, serverArgs } from './app-server.mjs';

const firestore = firebaseConfig.emulators.firestore;
const proxyPort = firestore.port + 1;

const key = process.env.STRIPE_E2E_SECRET_KEY;
if (!key?.startsWith('sk_test_') && !key?.startsWith('rk_test_')) {
  throw new Error('STRIPE_E2E_SECRET_KEY に専用 Sandbox のテストキーを設定してください');
}
const children = [];
const start = (command, args, options = {}) => {
  const child = spawn(command, args, { stdio: 'inherit', detached: true, ...options });
  children.push(child);
  child.on('error', (error) => {
    console.error(error);
    process.exit(1);
  });
  return child;
};
const stop = () => {
  for (const child of children) {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
  }
  proxy.close();
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
process.on('exit', stop);

const proxy = createFirestoreAdminProxy(firestore);
proxy.listen(proxyPort, firestore.host);
await once(proxy, 'listening');

const stripe = start(
  'stripe',
  [
    'listen',
    '--events',
    'customer.subscription.created,customer.subscription.updated,customer.subscription.deleted',
    '--forward-to',
    new URL('/api/stripe/webhook', appUrl).href,
    '--skip-update',
    '--color',
    'off',
  ],
  { env: { ...process.env, STRIPE_API_KEY: key }, stdio: ['ignore', 'pipe', 'pipe'] },
);
const secret = await new Promise((resolve, reject) => {
  const timeout = setTimeout(() => reject(new Error('Stripe CLI の接続がタイムアウトしました')), 30_000);
  let output = '';
  const read = (chunk) => {
    output += chunk.toString();
    const lines = output.split('\n');
    output = lines.pop();
    for (const line of lines) {
      const match = line.match(/whsec_[a-zA-Z0-9]+/);
      if (match) {
        clearTimeout(timeout);
        resolve(match[0]);
      }
      // 出力チャンクの境界にかかった署名シークレットも、一行に結合してから伏せる。
      process.stdout.write(`${line.replace(/whsec_[a-zA-Z0-9]+/g, '[redacted]')}\n`);
    }
  };
  stripe.stdout.on('data', read);
  stripe.stderr.on('data', read);
  stripe.once('exit', (code) => {
    clearTimeout(timeout);
    reject(new Error(`Stripe CLI exited: ${code}`));
  });
});
const env = {
  ...process.env,
  STRIPE_SECRET_KEY: key,
  STRIPE_WEBHOOK_SECRET: secret,
  FIRESTORE_EMULATOR_HOST: `${firestore.host}:${proxyPort}`,
};
const firebase = start(
  'node',
  [
    'firebase/test/emulator-cli.mjs',
    'emulators:exec',
    '--only',
    'auth,firestore,storage',
    '--project',
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    '--config',
    'firebase/firebase-stripe-e2e.json',
    `FIRESTORE_EMULATOR_HOST=${firestore.host}:${proxyPort} pnpm preview ${serverArgs}`,
  ],
  { env },
);
const [code] = await once(firebase, 'exit');
process.exit(code ?? 1);
