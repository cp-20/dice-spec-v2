import { type FieldValue, Timestamp } from 'firebase/firestore';
import * as v from 'valibot';

import { CCFOLIA_CHARACTER_SCHEMA_VERSION, ccfoliaCharacterDataSchema } from '../model';

const ccfoliaCharacterDocumentSchema = v.object({
  id: v.string(),
  schemaVersion: v.literal(CCFOLIA_CHARACTER_SCHEMA_VERSION),
  revision: v.pipe(v.number(), v.integer(), v.minValue(1)),
  ...ccfoliaCharacterDataSchema.entries,
  createdAt: v.instance(Timestamp),
  updatedAt: v.instance(Timestamp),
});

export type CcfoliaCharacterDocument = v.InferOutput<typeof ccfoliaCharacterDocumentSchema>;

export type NewCcfoliaCharacterDocument = Omit<CcfoliaCharacterDocument, 'createdAt' | 'updatedAt'> & {
  createdAt: FieldValue;
  updatedAt: FieldValue;
};

export const parseCcfoliaCharacterDocument = (value: unknown, documentId: string): CcfoliaCharacterDocument => {
  const character = v.parse(ccfoliaCharacterDocumentSchema, value);
  if (character.id !== documentId) throw new Error('CCFOLIA character document ID does not match its path');
  return character;
};
