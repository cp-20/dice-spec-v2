import { useAtom } from 'jotai';
import { picklist } from 'valibot';

import { atomWithLocalStorage } from '@/shared/lib/atomWithLocalStorage';

import type { ShareDestination } from '../shareUrl';

const shareDestinationAtom = atomWithLocalStorage<ShareDestination>(
  'analysis-share-destination',
  'X',
  picklist(['X', 'Bluesky']),
);

export const useShareDestination = () => useAtom(shareDestinationAtom);
