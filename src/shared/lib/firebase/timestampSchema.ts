import { Timestamp } from 'firebase/firestore';
import * as v from 'valibot';

export const timestampSchema = v.instance(Timestamp);
