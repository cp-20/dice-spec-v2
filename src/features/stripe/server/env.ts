import { requiredEnv } from '@/shared/lib/env';

type ServerVariable =
  | 'APP_ORIGIN'
  | 'FIREBASE_CLIENT_EMAIL'
  | 'FIREBASE_FIRESTORE_DATABASE_ID'
  | 'FIREBASE_PRIVATE_KEY'
  | 'FIREBASE_PROJECT_ID'
  | 'FIREBASE_WEB_API_KEY'
  | 'FIRESTORE_EMULATOR_HOST'
  | 'STRIPE_AUDIT_DISCORD_WEBHOOK_URL'
  | 'STRIPE_DISCORD_WEBHOOK_URL'
  | 'STRIPE_PRICE_ID_PRO_MONTHLY'
  | 'STRIPE_PRICE_ID_PRO_YEARLY'
  | 'STRIPE_SECRET_KEY'
  | 'STRIPE_WEBHOOK_SECRET';

export const serverEnv = (name: ServerVariable) => requiredEnv(name, process.env[name]);
