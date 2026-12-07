import * as auth from './auth';
import * as clients from './clients';
import * as logger from './logger';
import * as webhook from './webhook';

const createStripeCustomerMock = vi.fn(async () => ({ id: 'cus_1' }));
const createCheckoutSessionMock = vi.fn(async () => ({ id: 'cs_1', url: 'https://checkout.dicespec.test/cs_1' }));
const updateUserMock = vi.fn<(userId: string, data: Record<string, unknown>) => Promise<void>>(async () => {
  throw new Error('User not found');
});
const getUserByIdMock = vi.fn(async (): Promise<{ plan?: string; stripeCustomerId?: string } | null> => null);

vi.doMock('./auth', () => ({
  ...auth,
  getAuthenticatedUser: vi.fn(async () => ({ uid: 'user_1', name: 'User', email: 'user@dicespec.test' })),
}));
vi.doMock('./clients', () => ({
  ...clients,
  getPriceId: vi.fn(() => 'price_1'),
  getStripeClient: vi.fn(async () => ({
    customers: { create: createStripeCustomerMock },
    checkout: { sessions: { create: createCheckoutSessionMock } },
  })),
  getStripeCustomerIdByUserId: vi.fn(async () => undefined),
  getSubscriptionById: vi.fn(),
  getUserById: getUserByIdMock,
  updateUserById: updateUserMock,
}));
vi.doMock('./logger', () => ({ ...logger, scheduleStripeLog: vi.fn() }));
vi.doMock('./webhook', () => ({
  ...webhook,
  appendEventContext: vi.fn(),
  constructStripeEvent: vi.fn(),
  processStripeEvent: vi.fn(),
}));

beforeEach(() => {
  vi.stubEnv('APP_ORIGIN', 'https://dicespec.test');
  createStripeCustomerMock.mockClear();
  createCheckoutSessionMock.mockClear();
  updateUserMock.mockClear();
  getUserByIdMock.mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const requestCheckout = async () => {
  const { stripeApp } = await import('./app');
  return stripeApp.request('/api/stripe/create-checkout-session', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'subscription.pro', interval: 'yearly' }),
  });
};

test('以前は Customer 作成後に User not found になった文書不在リクエストを Stripe の前で拒否する', async () => {
  const { stripeApp } = await import('./app');
  const response = await stripeApp.request('/api/stripe/create-customer', { method: 'POST' });

  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ error: 'User not found' });
  expect(createStripeCustomerMock).not.toHaveBeenCalled();
  expect(updateUserMock).not.toHaveBeenCalled();
});

test('ユーザードキュメントが無い Checkout は顧客を作らず拒否する', async () => {
  const response = await requestCheckout();

  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: 'Stripe customer not found' });
  expect(createStripeCustomerMock).not.toHaveBeenCalled();
  expect(createCheckoutSessionMock).not.toHaveBeenCalled();
});

test('Stripe 顧客が未作成でも Checkout で同じ冪等キーを使って顧客を作る', async () => {
  getUserByIdMock.mockResolvedValueOnce({ plan: 'free', stripeCustomerId: '' });
  updateUserMock.mockResolvedValueOnce(undefined);
  const response = await requestCheckout();

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ sessionId: 'cs_1', url: 'https://checkout.dicespec.test/cs_1' });
  expect(createStripeCustomerMock).toHaveBeenCalledWith(
    { email: 'user@dicespec.test', name: 'User', metadata: { userId: 'user_1' } },
    { idempotencyKey: 'firebase-user-user_1' },
  );
  expect(updateUserMock).toHaveBeenCalledWith('user_1', { stripeCustomerId: 'cus_1' });
  expect(createCheckoutSessionMock).toHaveBeenCalledWith(
    expect.objectContaining({ customer: 'cus_1', mode: 'subscription' }),
  );
});

test('作成済みの Stripe 顧客では顧客を作り直さず Checkout する', async () => {
  getUserByIdMock.mockResolvedValueOnce({ plan: 'free', stripeCustomerId: 'cus_existing' });
  const response = await requestCheckout();

  expect(response.status).toBe(200);
  expect(createStripeCustomerMock).not.toHaveBeenCalled();
  expect(updateUserMock).not.toHaveBeenCalled();
  expect(createCheckoutSessionMock).toHaveBeenCalledWith(
    expect.objectContaining({ customer: 'cus_existing', mode: 'subscription' }),
  );
});
