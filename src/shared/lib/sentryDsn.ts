import { testEnv } from './env';

export const sentryDsn = testEnv
  ? undefined
  : 'https://d386299f61f671f59b628106b52774ba@o4510084181131264.ingest.us.sentry.io/4510084182245376';
