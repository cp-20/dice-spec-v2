import { hc } from 'hono/client';

import type { BillingInterval, CheckoutStatus } from '@/features/stripe/contract';
import type { StripeAppType } from '@/features/stripe/server/app';
import { getFirebaseAuth } from '@/shared/lib/firebase/auth';

interface CreateCustomerResponse {
  customerId: string;
}

const getClient = () => hc<StripeAppType>(window.location.origin);

const getAuthHeader = async () => {
  const auth = getFirebaseAuth();
  const idToken = await auth.currentUser?.getIdToken();

  if (!idToken) {
    throw new Error('Missing Firebase authentication token');
  }

  return { authorization: `Bearer ${idToken}` };
};

export async function createCustomer(): Promise<CreateCustomerResponse> {
  const client = getClient();
  // 認証状態が変わるためリクエスト間で結果を共有しない。重複作成はサーバーの冪等キーで防ぐ。
  const res = await client.api.stripe['create-customer'].$post({ json: {} }, { headers: await getAuthHeader() });
  if (!res.ok) {
    throw new Error('Failed to create customer', { cause: await res.json() });
  }
  return res.json();
}

interface CreateCheckoutSessionParams {
  interval: BillingInterval;
}

interface CreateCheckoutSessionResponse {
  sessionId: string;
  url: string;
}

export async function createCheckoutSession(
  params: CreateCheckoutSessionParams,
): Promise<CreateCheckoutSessionResponse> {
  const client = getClient();
  const res = await client.api.stripe['create-checkout-session'].$post(
    { json: { ...params, type: 'subscription.pro' } },
    { headers: await getAuthHeader() },
  );

  if (!res.ok) {
    throw new Error('Failed to create checkout session', { cause: await res.json() });
  }

  const data = await res.json();
  return data;
}

export const getCheckoutStatus = async (sessionId: string): Promise<CheckoutStatus> => {
  const response = await getClient().api.stripe['checkout-status'].$post(
    { json: { sessionId } },
    { headers: await getAuthHeader() },
  );
  if (!response.ok) throw new Error('決済状況を確認できませんでした');
  return response.json();
};

interface CreatePortalSessionResponse {
  url: string;
}

export async function createPortalSession(): Promise<CreatePortalSessionResponse> {
  const client = getClient();
  const res = await client.api.stripe['create-portal-session'].$post({ json: {} }, { headers: await getAuthHeader() });

  if (!res.ok) {
    throw new Error('Failed to create portal session', { cause: await res.json() });
  }

  const data = await res.json();
  return data;
}
