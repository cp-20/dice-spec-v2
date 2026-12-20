'use client';

import { useReportWebVitals } from 'next/web-vitals';
import type { FC } from 'react';
import type { WebVitalsMetric } from 'vinext/shims/web-vitals';

import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';

export const reportWebVital = ({
  id,
  name,
  value,
  rating,
}: Pick<WebVitalsMetric, 'id' | 'name' | 'value' | 'rating'>) => {
  sendGoogleAnalyticsEvent(name, {
    event_label: id,
    event_action: name,
    non_interaction: true,
    value: Math.round(name === 'CLS' ? value * 1000 : value),
    event_category: 'Web Vitals',
    rating,
  });
};

export const WebVitals: FC = () => {
  useReportWebVitals(reportWebVital);
  return null;
};
