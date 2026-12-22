import * as v from 'valibot';

import { timestampSchema } from '@/shared/lib/firebase/timestampSchema';

import { CCFOLIA_CHARACTER_SCHEMA_VERSION, ccfoliaCharacterDataSchema } from '../model';

const ccfoliaCharacterDocumentSchema = v.object({
  id: v.string(),
  schemaVersion: v.literal(CCFOLIA_CHARACTER_SCHEMA_VERSION),
  revision: v.pipe(v.number(), v.integer(), v.minValue(1)),
  ...ccfoliaCharacterDataSchema.entries,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});

export type CcfoliaCharacterDocument = v.InferOutput<typeof ccfoliaCharacterDocumentSchema>;

export const parseCcfoliaCharacterDocument = (value: unknown, documentId: string): CcfoliaCharacterDocument => {
  const character = v.parse(ccfoliaCharacterDocumentSchema, value);
  if (character.id !== documentId) throw new Error('CCFOLIA character document ID does not match its path');
  return character;
};
