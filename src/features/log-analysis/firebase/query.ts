import * as v from 'valibot';

import { systemIds } from '../model';

export const ALL_SYSTEM_ID = 'all-systems';

export const analysisSystemFilterSchema = v.picklist([ALL_SYSTEM_ID, ...systemIds]);
export type AnalysisSystemFilter = v.InferOutput<typeof analysisSystemFilterSchema>;

export const analysisSortSchema = v.picklist(['newest', 'oldest', 'deviationScoreDesc', 'deviationScoreAsc']);
export type AnalysisSort = v.InferOutput<typeof analysisSortSchema>;
