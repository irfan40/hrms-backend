import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { config } from '../config/env';
import { AuthRevocationModel } from './revocation.model';

const BCRYPT_ROUNDS = 12;

/** Minimum 12 characters with at least one letter and one digit. */
export const passwordSchema = z
  .string()
  .min(12, 'Password must be at least 12 characters')
  .max(128, 'Password must be at most 128 characters')
  .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), 'Password must contain at least one letter and one digit');

export const hashPassword = (plain: string): Promise<string> => bcrypt.hash(plain, BCRYPT_ROUNDS);

export const verifyPassword = (plain: string, hash: string): Promise<boolean> => bcrypt.compare(plain, hash);

/** A hash to compare against when the user does not exist, so timing does not reveal valid usernames. */
let dummyHash: string | null = null;
export const getDummyHash = async (): Promise<string> => {
  if (!dummyHash) dummyHash = await bcrypt.hash('dummy-password-for-timing', BCRYPT_ROUNDS);
  return dummyHash;
};

/** Revokes every token issued to the user up to now. */
export const revokeUserSessions = async (userId: string): Promise<void> => {
  const nowMs = Date.now();
  await AuthRevocationModel.create({
    userId,
    // Tokens issued at or before this millisecond are rejected.
    before: nowMs + 1,
    expiresAt: new Date(nowMs + (config.JWT_EXPIRES_IN + 60) * 1000),
  });
};
