import { testEnv } from './env';

// Emulator を使う本番ビルドでも本番の監視・リプレイを起動しない。
export const sentryDsn = testEnv
  ? undefined
  : 'https://d386299f61f671f59b628106b52774ba@o4510084181131264.ingest.us.sentry.io/4510084182245376';
