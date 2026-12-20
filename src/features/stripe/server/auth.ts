import { runtimeEnv, testEnv } from '@/shared/lib/env';

import { scheduleStripeLog } from './logger';

type FirebaseUser = {
  localId?: string;
  email?: string;
  displayName?: string;
};

export class FirebaseUserError extends Error {}

const isFirebaseUserError = (body: string): boolean => {
  try {
    const payload = JSON.parse(body) as { error?: { message?: unknown } };
    return payload.error?.message === 'INVALID_ID_TOKEN' || payload.error?.message === 'USER_NOT_FOUND';
  } catch {
    return false;
  }
};

export const getBearerToken = (authorizationHeader: string | undefined) => {
  return authorizationHeader?.match(/^Bearer (\S+)$/i)?.[1] ?? null;
};

export const getFirebaseLookupUrl = () => {
  const emulator = testEnv?.emulators;
  const origin = emulator
    ? `${emulator.authUrl}/identitytoolkit.googleapis.com`
    : 'https://identitytoolkit.googleapis.com';
  return `${origin}/v1/accounts:lookup?key=${runtimeEnv.firebase.webApiKey}`;
};

const lookupFirebaseUserByIdToken = async (idToken: string) => {
  const response = await fetch(getFirebaseLookupUrl(), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });

  return readFirebaseUser(response);
};

export const readFirebaseUser = async (response: Response) => {
  if (!response.ok) {
    const body = await response.text();
    const message = `Firebase ID token verification failed with status ${response.status}: ${body}`;
    throw isFirebaseUserError(body) ? new FirebaseUserError(message) : new Error(message);
  }

  const payload = (await response.json()) as { users?: FirebaseUser[] };
  return payload.users?.[0] ?? null;
};

export const getBillingIdentity = (user: FirebaseUser | null) => {
  if (!user?.localId) throw new FirebaseUserError('No Firebase user was resolved from ID token');
  return {
    uid: user.localId,
    email: user.email ?? 'unknown@dicespec.app',
    name: user.displayName ?? 'unknown',
  };
};

export const getAuthenticatedUser = async (authorizationHeader: string | undefined, eventType: string) => {
  const idToken = getBearerToken(authorizationHeader);
  if (!idToken) {
    scheduleStripeLog({ level: 'warning', eventType, message: 'Missing or invalid authorization header' });
    return null;
  }

  try {
    const user = await lookupFirebaseUserByIdToken(idToken);
    const identity = getBillingIdentity(user);
    if (!user?.email || !user.displayName) {
      scheduleStripeLog({ level: 'warning', eventType, message: 'Authenticated user is missing email or name' });
    }
    return identity;
  } catch (error) {
    console.error('Failed to verify Firebase ID token:', error);
    scheduleStripeLog({
      level: error instanceof FirebaseUserError ? 'warning' : 'error',
      eventType,
      message: 'Firebase ID token verification failed',
      error,
    });
    return null;
  }
};
