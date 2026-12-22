import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  experimental: { globalNotFound: true },
  redirects: async () => [
    // 空のワイルドカードが転送先に残らないよう、トップは個別に指定する。
    { source: '/en', destination: '/', permanent: true },
    { source: '/en/:path*', destination: '/:path*', permanent: true },
  ],
  // 静的ファイルはWorkerを通らないため、public/_headers と二重に書く。
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        { key: 'Content-Security-Policy', value: "base-uri 'none'; frame-ancestors 'none'; object-src 'none'" },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
      ],
    },
    {
      // 切り替え中に404になったJSや、非公開にした解析の内容が期限まで返らないよう、/_next と個別の解析は除く。
      source: '/((?!api/|_next/|analyze-logs/(?!list$)).*)',
      headers: [
        // vinext が付ける1年の期限では、切り替え中に保存された前の版の画面が次のデプロイまで残る。
        // s-maxage で指定すると、Worker の失敗時に保存済みの画面を代わりに返せなくなる。
        { key: 'Cloudflare-CDN-Cache-Control', value: 'max-age=60' },
      ],
    },
    // Cache-Control のない応答は、Cloudflare が既定の期限で保存する。
    { source: '/api/:path*', headers: [{ key: 'Cache-Control', value: 'no-store' }] },
  ],
  pageExtensions: ['md', 'mdx', 'ts', 'tsx'],
  htmlLimitedBots: /Google-Site-Verification/,
};

export default nextConfig;
