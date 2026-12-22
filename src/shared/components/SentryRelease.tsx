// JSに埋め込むと、デプロイのたびにファイル名が変わる。
export const SentryRelease = () => (
  <script
    // ブラウザは値を持たないので、サーバーが出力した内容との違いを許す。
    suppressHydrationWarning
    dangerouslySetInnerHTML={{ __html: `SENTRY_RELEASE={id:${JSON.stringify(process.env.SENTRY_RELEASE)}}` }}
  />
);
