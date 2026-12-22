import { buildEnv } from '@/shared/lib/env';

/**
 * Sentry の SDK が読む変数で、イベントに付けるリリースを渡す。
 * JSに埋め込むとデプロイのたびにファイル名が変わるため、すべての html 要素の中に置く。
 */
export const SentryRelease = () => (
  <script
    // ブラウザは値を持たないので、サーバーが出力した内容との違いを許す。
    suppressHydrationWarning
    dangerouslySetInnerHTML={{ __html: `SENTRY_RELEASE={id:${JSON.stringify(buildEnv.sentryRelease)}}` }}
  />
);
