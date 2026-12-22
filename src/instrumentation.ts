import { captureServerException } from '@/shared/lib/server/sentry';

export const onRequestError = (
  error: unknown,
  _request: unknown,
  { routePath, routeType }: { routePath: string; routeType: string },
) => captureServerException(error, { routePath, routeType });
