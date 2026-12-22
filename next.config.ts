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
  ],
  pageExtensions: ['md', 'mdx', 'ts', 'tsx'],
  htmlLimitedBots: /Google-Site-Verification/,
};

export default nextConfig;
