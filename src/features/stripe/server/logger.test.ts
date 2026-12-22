import { setEnv } from '@/test/env';

import { discordWebhookUrl, stripeLogMessages } from './logger';

const timestamp = '2026-01-01T00:00:00.000Z';
describe('stripeLogMessages', () => {
  test('監査ログは embed を使わず1行の JSON inline code で送る', () => {
    const { audit, notification } = stripeLogMessages(
      {
        level: 'info',
        eventType: 'customer.created',
        message: 'Stripeユーザーが作成されました',
        userId: 'user_1',
        details: { customerId: 'cus_1' },
      },
      timestamp,
    );

    const content = audit.content;
    expect(notification).toBeUndefined();
    expect(audit).not.toHaveProperty('embeds');
    expect(content.startsWith('`')).toBe(true);
    expect(content.endsWith('`')).toBe(true);
    expect(content).not.toContain('\n');
    expect(content).toContain('"customerId":"cus_1"');
  });

  test('通知対象の決済ログだけを簡潔な embed として通常ログへ送る', () => {
    const { notification } = stripeLogMessages(
      {
        level: 'success',
        eventType: 'invoice.paid',
        message: 'サブスクリプションが自動更新されました',
        notify: true,
        userId: 'user_1',
        details: { amountPaid: 500, currency: 'USD', billingInterval: 'monthly' },
      },
      timestamp,
    );

    const embeds = notification!.embeds;
    expect(embeds[0]?.title).toContain('サブスクリプションが自動更新されました');
    expect(embeds[0]?.description).toContain('USD');
    expect(embeds[0]?.description).toContain('USD 500（最小通貨単位）');
    expect(embeds[0]).not.toHaveProperty('fields');
  });

  test('0桁通貨は金額を割らずに表示する', () => {
    const { notification } = stripeLogMessages(
      {
        level: 'success',
        eventType: 'checkout.session.completed',
        message: 'ユーザーがPROプランを契約しました',
        notify: true,
        details: { amountTotal: 500, currency: 'JPY' },
      },
      timestamp,
    );

    const embeds = notification!.embeds;
    expect(embeds[0]?.description).toContain('JPY');
    expect(embeds[0]?.description).toContain('500');
  });

  test('JPY以外の通貨は最小通貨単位の元金額で表示する', () => {
    const { notification } = stripeLogMessages(
      {
        level: 'success',
        eventType: 'invoice.paid',
        message: '支払いが完了しました',
        notify: true,
        details: { amountPaid: 500, currency: 'ISK' },
      },
      timestamp,
    );

    const embeds = notification!.embeds;
    expect(embeds[0]?.description).toContain('ISK');
    expect(embeds[0]?.description).toContain('ISK 500（最小通貨単位）');
  });

  test('追加認証通知には請求書へのリンクを表示する', () => {
    const { notification } = stripeLogMessages(
      {
        level: 'warning',
        eventType: 'invoice.payment_action_required',
        message: '追加認証が必要です',
        notify: true,
        details: { hostedInvoiceUrl: 'https://invoice.dicespec.test/i/acct_1/inv_1' },
      },
      timestamp,
    );

    const embeds = notification!.embeds;
    expect(embeds[0]?.description).toContain('[請求書を開く](https://invoice.dicespec.test/i/acct_1/inv_1)');
  });

  test('エラーログは明示指定なしでも通常ログへ送る', () => {
    const { audit, notification } = stripeLogMessages(
      {
        level: 'error',
        eventType: 'webhook',
        message: 'Webhook processing failed',
        error: new Error('Stripe unavailable'),
      },
      timestamp,
    );

    expect(audit.content).toContain('error');
    expect(notification?.embeds).toHaveLength(1);
  });

  test('長い監査ログも Discord の文字数制限内に収める', () => {
    const { audit } = stripeLogMessages(
      {
        level: 'info',
        eventType: `test.large.${'\\'.repeat(400)}`,
        message: `\`\`\`${'\\'.repeat(400)}`,
        userId: '\\'.repeat(400),
        details: { value: '\\'.repeat(4000) },
        error: new Error('\\'.repeat(400)),
      },
      timestamp,
    );

    const content = audit.content;
    expect(content.length).toBeLessThanOrEqual(2000);
    expect(content.match(/`/g)).toHaveLength(2);
    expect(content).toContain('\\u0060\\u0060\\u0060');
    expect(content).toContain('Discord の文字数制限により省略');
  });

  test('エラー名を監査ログの文字数制限内に収める', () => {
    const error = new Error('テストエラー');
    error.name = 'a'.repeat(4000);

    const { audit } = stripeLogMessages(
      { level: 'info', eventType: 'test.error-name', message: 'エラー名テスト', error },
      timestamp,
    );

    const content = audit.content;
    expect(content.length).toBeLessThanOrEqual(2000);
    expect(content).toContain(`"name":"${'a'.repeat(237)}..."`);
  });

  test('Error 以外のオブジェクトも監査ログに残す', () => {
    const { audit } = stripeLogMessages(
      {
        level: 'error',
        eventType: 'test.object-error',
        message: 'オブジェクトエラーのテスト',
        error: { code: 'service_unavailable', message: '一時的に利用できません' },
      },
      timestamp,
    );

    const content = audit.content;
    expect(content).toContain('service_unavailable');
    expect(content).toContain('一時的に利用できません');
  });

  test('JSONに変換できないエラーも監査ログに残す', () => {
    const { audit } = stripeLogMessages(
      {
        level: 'error',
        eventType: 'test.undefined-json',
        message: 'JSON変換エラーのテスト',
        error: { toJSON: () => undefined },
      },
      timestamp,
    );

    const content = audit.content;
    const auditLog = JSON.parse(content.slice(1, -1)) as { error: { message: string } };
    expect(JSON.parse(auditLog.error.message)).toEqual({ serializationError: 'undefined' });
  });

  test('循環参照のある例外でも、イベントと監査ログのエラー情報を失わない', () => {
    const error: { cause?: unknown } = {};
    error.cause = error;
    const { audit } = stripeLogMessages(
      { level: 'error', eventType: 'invoice.paid', message: '請求確認失敗', error },
      timestamp,
    );
    const entry = JSON.parse(audit.content.slice(1, -1));
    expect(entry.eventType).toBe('invoice.paid');
    expect(JSON.parse(entry.error.message)).toHaveProperty('serializationError');
  });

  test('詳細がなくても文字列の例外を記録し、記号のエスケープで膨らむ内容もDiscordの上限に収める', () => {
    const { audit, notification } = stripeLogMessages(
      { level: 'error', eventType: 'webhook', userId: '`'.repeat(160), message: '`'.repeat(320), error: 'timeout' },
      timestamp,
    );
    expect(audit.content.length).toBeLessThanOrEqual(2000);
    expect(JSON.parse(audit.content.slice(1, -1))).toMatchObject({ eventType: 'webhook', truncated: true });
    expect(notification?.embeds[0]!.description).toContain('timeout');
  });

  test('通知タイトルを Discord の文字数制限内に収める', () => {
    const { notification } = stripeLogMessages(
      {
        level: 'success',
        eventType: 'test.long-title',
        message: 'a'.repeat(400),
        notify: true,
      },
      timestamp,
    );

    const embeds = notification!.embeds;
    expect(embeds[0]?.title.length).toBe(256);
    expect(embeds[0]?.title.endsWith('...')).toBe(true);
  });

  test.each([
    ['audit', 'STRIPE_AUDIT_DISCORD_WEBHOOK_URL'],
    ['notification', 'STRIPE_DISCORD_WEBHOOK_URL'],
  ] as const)('%s の送信先は HTTPS の URL だけを許可する', (destination, name) => {
    setEnv({ TEST_SERVICES_PORT: undefined, [name]: 'https://discord.dicespec.test/webhook' });
    expect(discordWebhookUrl(destination)).toBe('https://discord.dicespec.test/webhook');
    setEnv({ [name]: 'http://discord.dicespec.test/webhook' });
    expect(() => discordWebhookUrl(destination)).toThrow(`${name} must use HTTPS`);
  });
});
