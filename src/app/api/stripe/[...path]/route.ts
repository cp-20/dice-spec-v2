import { stripeApp } from '@/features/stripe/server/app';

export const POST = (request: Request) => stripeApp.fetch(request);
