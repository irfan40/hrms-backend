import { z } from 'zod';
import mongoose from 'mongoose';
import { partialUpdate } from '../../../common/utils/partialUpdate';

export const mongoIdSchema = z.string().refine(
  (val) => mongoose.Types.ObjectId.isValid(val),
  { message: 'Invalid ID format' }
);

export const createQualificationSchema = z.object({
  category: z.enum(['education', 'licenses', 'skills', 'languages', 'memberships']),
  name: z.string().min(1, 'Qualification name/title is required'),
  subtitle: z.string().optional().default(''),
  details: z.record(z.string(), z.any()).optional().default({}),
});

export const updateQualificationSchema = partialUpdate(createQualificationSchema);

export const queryQualificationSchema = z.object({
  category: z.enum(['education', 'licenses', 'skills', 'languages', 'memberships']).optional(),
  search: z.string().optional(),
});
