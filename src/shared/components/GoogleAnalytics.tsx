'use client';

import Script from 'next/script';

import { onGoogleAnalyticsLoad } from '@/shared/lib/googleAnalytics';

export const GoogleAnalytics = ({ measurementId }: { measurementId: string }) => {
  return (
    <>
      <Script
        id="google-analytics-init"
        strategy="afterInteractive"
        dangerouslySetInnerHTML={{
          __html: `
            window.dataLayer = window.dataLayer || [];
            window.gtag = function(){window.dataLayer.push(arguments);};
            window.gtag('js', new Date());
            window.gtag('config', ${JSON.stringify(measurementId)});
          `,
        }}
      />
      <Script
        id="google-analytics"
        strategy="afterInteractive"
        src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`}
        onLoad={onGoogleAnalyticsLoad}
      />
    </>
  );
};
