import { after } from 'next/server';

import { testEnv } from '@/shared/lib/env';
import { captureServerException } from '@/shared/lib/server/sentry';

import { serverEnv } from './env';

type StripeLogLevel = 'info' | 'success' | 'error' | 'warning';

type StripeLog = {
  level: StripeLogLevel;
  eventType: string;
  message: string;
  notify?: boolean;
  userId?: string;
  details?: Record<string, unknown>;
  error?: unknown;
};

const DISCORD_MAX_CONTENT_LENGTH = 2000;
const DISCORD_MAX_TITLE_LENGTH = 256;
const DISCORD_MAX_DESCRIPTION_LENGTH = 4096;
const MAX_ERROR_MESSAGE_LENGTH = 240;

const levels = {
  success: { color: 0x28a745, emoji: '✅' },
  error: { color: 0xdc3545, emoji: '❌' },
  warning: { color: 0xffc107, emoji: '⚠️' },
  info: { color: 0x007bff, emoji: 'ℹ️' },
} as const satisfies Record<StripeLogLevel, { color: number; emoji: string }>;

const truncate = (value: string, maxLength: number): string => {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, Math.max(0, maxLength - 3))}...`;
};

const stringifyJson = (value: unknown): string => {
  try {
    return JSON.stringify(value) ?? JSON.stringify({ serializationError: 'undefined' });
  } catch {
    return JSON.stringify({ serializationError: String(value) });
  }
};

const getErrorSummary = (error: unknown): Record<string, unknown> => {
  if (error instanceof Error) {
    return {
      name: truncate(error.name, MAX_ERROR_MESSAGE_LENGTH),
      message: truncate(error.message, MAX_ERROR_MESSAGE_LENGTH),
    };
  }

  return {
    type: typeof error,
    message: truncate(
      typeof error === 'object' && error !== null ? stringifyJson(error) : String(error),
      MAX_ERROR_MESSAGE_LENGTH,
    ),
  };
};

const formatAmount = (amount: number, currency: string | null): string => {
  if (!currency) return `${amount}（最小通貨単位）`;

  const normalizedCurrency = currency.toUpperCase();
  if (normalizedCurrency === 'JPY') {
    const formatter = new Intl.NumberFormat('ja-JP', {
      style: 'currency',
      currency: 'JPY',
      currencyDisplay: 'code',
    });
    return formatter.format(amount);
  }

  // ISK など JPY 以外は換算せず、最小通貨単位の元の金額を表示する。
  return `${currency} ${amount}（最小通貨単位）`;
};

const buildAuditContent = (log: StripeLog, timestamp: string): string => {
  const payload = {
    timestamp,
    level: log.level,
    eventType: truncate(log.eventType, 160),
    message: truncate(log.message, 320),
    userId: log.userId ? truncate(log.userId, 160) : undefined,
    details: log.details,
    error: log.error ? getErrorSummary(log.error) : undefined,
  };
  const maxJsonLength = DISCORD_MAX_CONTENT_LENGTH - 2;
  let json = stringifyJson(payload).replaceAll('`', '\\u0060');

  if (json.length > maxJsonLength) {
    json = stringifyJson({
      ...payload,
      details: log.details ? truncate(stringifyJson(log.details), 600) : undefined,
      truncated: true,
    }).replaceAll('`', '\\u0060');
  }

  if (json.length > maxJsonLength) {
    json = stringifyJson({
      timestamp,
      level: log.level,
      eventType: truncate(log.eventType, 80),
      message: truncate(log.message, 160),
      details: 'Discord の文字数制限により省略',
      truncated: true,
    }).replaceAll('`', '\\u0060');
  }

  return `\`${json}\``;
};

const readDetail = (details: Record<string, unknown> | undefined, key: string): string | null => {
  const value = details?.[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
};

const buildNotificationDescription = (log: StripeLog): string => {
  const details = log.details;
  const lines = [`イベント: \`${truncate(log.eventType, 160)}\``];

  if (log.userId) lines.push(`ユーザー: \`${truncate(log.userId, 160)}\``);

  const billingInterval = readDetail(details, 'billingInterval');
  if (billingInterval) lines.push(`契約間隔: \`${billingInterval}\``);

  const amount = details?.amountPaid ?? details?.amountDue ?? details?.amountTotal;
  const currency = readDetail(details, 'currency');
  if (typeof amount === 'number') lines.push(`金額: \`${formatAmount(amount, currency)}\``);

  const cancelAt = readDetail(details, 'cancelAt');
  if (cancelAt) lines.push(`終了予定: \`${cancelAt}\``);

  const nextPaymentAttempt = readDetail(details, 'nextPaymentAttempt');
  if (nextPaymentAttempt) lines.push(`次回決済試行: \`${nextPaymentAttempt}\``);

  const failureMessage = readDetail(details, 'failureMessage');
  if (failureMessage) lines.push(`理由: ${truncate(failureMessage, 500)}`);

  const hostedInvoiceUrl = readDetail(details, 'hostedInvoiceUrl');
  if (hostedInvoiceUrl) lines.push(`[請求書を開く](${hostedInvoiceUrl})`);

  if (log.error) {
    const error = getErrorSummary(log.error);
    lines.push(`エラー: \`${truncate(String(error.message), MAX_ERROR_MESSAGE_LENGTH)}\``);
  }

  return truncate(lines.join('\n'), DISCORD_MAX_DESCRIPTION_LENGTH);
};

const webhookVariables = {
  audit: 'STRIPE_AUDIT_DISCORD_WEBHOOK_URL',
  notification: 'STRIPE_DISCORD_WEBHOOK_URL',
} as const;
type Destination = keyof typeof webhookVariables;

export const discordWebhookUrl = (destination: Destination) => {
  if (testEnv?.servicesPort) return `http://127.0.0.1:${testEnv.servicesPort}/discord/${destination}`;
  const url = serverEnv(webhookVariables[destination]);
  if (new URL(url).protocol !== 'https:') throw new Error(`${webhookVariables[destination]} must use HTTPS`);
  return url;
};

const postDiscordWebhook = async (destination: Destination, body: Record<string, unknown>) => {
  try {
    const res = await fetch(discordWebhookUrl(destination), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errorText = await res.text();
      console.error(`Failed to send Stripe ${destination} log:`, truncate(errorText, 500));
    }
  } catch (error) {
    console.error(`Failed to send Stripe ${destination} log:`, error);
  }
};

export const stripeLogMessages = (log: StripeLog, timestamp: string) => {
  const audit = { content: buildAuditContent(log, timestamp) };
  if (!log.notify && log.level !== 'error') return { audit };
  const { color, emoji } = levels[log.level];
  const notification = {
    embeds: [
      {
        title: truncate(`${emoji} ${log.message}`, DISCORD_MAX_TITLE_LENGTH),
        description: buildNotificationDescription(log),
        color,
        timestamp,
      },
    ],
  };
  return { audit, notification };
};

// 元の例外の文言には顧客のメールアドレスなどが入り得るため、種類と発生位置だけを引き継ぐ。
const withoutCustomerData = ({ message, error }: StripeLog) => {
  const report = new Error(message);
  if (error instanceof Error) {
    report.name = error.name;
    report.stack = error.stack?.replace(error.message, () => message);
  }
  return report;
};

/**
 * ログ送信の失敗で Stripe の処理を止めない。
 */
export const sendStripeLog = async (log: StripeLog) => {
  const timestamp = new Date().toISOString();
  const consolePayload = {
    eventType: log.eventType,
    message: log.message,
    userId: log.userId,
    details: log.details,
    error: log.error ? getErrorSummary(log.error) : undefined,
  };

  console.log(`[Stripe][${log.level}]`, consolePayload);

  // テスト中の通知先はローカルの受信サービスに限定する。
  if (testEnv?.emulators && !testEnv.servicesPort) return;
  const { audit, notification } = stripeLogMessages(log, timestamp);
  const requests = [postDiscordWebhook('audit', audit)];
  if (notification) requests.push(postDiscordWebhook('notification', notification));
  if (log.level === 'error') {
    requests.push(captureServerException(withoutCustomerData(log), { eventType: log.eventType }));
  }

  await Promise.all(requests);
};

export const scheduleStripeLog = (...params: Parameters<typeof sendStripeLog>) => {
  after(async () => {
    await sendStripeLog(...params);
  });
};
