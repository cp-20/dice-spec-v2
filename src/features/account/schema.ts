import * as v from 'valibot';

import { timestampSchema } from '@/shared/lib/firebase/timestampSchema';

const userPlanSchema = v.union([v.literal('free'), v.literal('pro')]);

export const publicUserSchema = v.object({
  id: v.string(),
  name: v.string(),
  avatarUrl: v.optional(
    v.pipe(
      v.nullable(v.string()),
      v.transform((url) => url ?? undefined),
    ),
  ),
  plan: userPlanSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});

export const userDocumentSchema = v.object({
  ...publicUserSchema.entries,
  stripeCustomerId: v.string(),
  stripeSubscriptionId: v.optional(v.string(), ''),
  analysisCount: v.optional(v.number(), 0),
  analysisCountSyncAnalysisId: v.optional(v.nullable(v.string()), null),
  ccfoliaCharacterCount: v.optional(v.number(), 0),
  ccfoliaCharacterCountSyncCharacterId: v.optional(v.nullable(v.string()), null),
});

export type UserDocument = v.InferOutput<typeof userDocumentSchema>;

export const toPublicUser = (user: UserDocument): v.InferOutput<typeof publicUserSchema> => ({
  id: user.id,
  name: user.name,
  ...(user.avatarUrl === undefined ? {} : { avatarUrl: user.avatarUrl }),
  plan: user.plan,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});
