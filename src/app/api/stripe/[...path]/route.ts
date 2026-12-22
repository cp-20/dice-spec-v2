import { stripeApp } from '@/features/stripe/server';

export const POST = (request: Request) => stripeApp.fetch(request);
