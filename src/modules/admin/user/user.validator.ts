import { z } from 'zod';
import mongoose from 'mongoose';
import { ROLES } from '../../../common/auth/token';
import { partialUpdate } from '../../../common/utils/partialUpdate';
import { passwordSchema } from '../../../common/auth/password';

export const mongoIdSchema = z.string().refine(
  (val) => mongoose.Types.ObjectId.isValid(val),
  { message: 'Invalid ID format' }
);

const roleSchema = z.enum(ROLES);

export const createUserSchema = z
  .object({
    username: z.string().trim().min(2, 'Username must be at least 2 characters').max(50),
    role: roleSchema.default('ESS'),
    empName: z.string().trim().min(1, 'Employee name is required'),
    status: z.enum(['Enabled', 'Disabled']).default('Enabled'),
    email: z.string().email('Invalid email').optional().or(z.literal('')),
    employeeId: z.string().trim().max(64).optional(),
    password: passwordSchema.optional(),
  });

export const updateUserSchema = partialUpdate(createUserSchema.omit({ password: true }));

export const updateUserStatusSchema = z.object({
  status: z.enum(['Enabled', 'Disabled']),
});

export const setPasswordSchema = z
  .object({
    password: passwordSchema,
    mustChangePassword: z.boolean().optional(),
  })
  .strict();

const optionalString = z.string().max(100).optional();

export const queryUserSchema = z.object({
  page: z
    .string()
    .optional()
    .transform((val) => Math.max(1, val ? parseInt(val, 10) || 1 : 1)),
  limit: z
    .string()
    .optional()
    .transform((val) => Math.min(200, Math.max(1, val ? parseInt(val, 10) || 50 : 50))),
  username: optionalString,
  role: roleSchema.optional(),
  empName: optionalString,
  status: z.enum(['Enabled', 'Disabled']).optional(),
});
