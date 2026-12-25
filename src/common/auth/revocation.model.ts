import mongoose, { Schema, Document } from 'mongoose';

/**
 * Two kinds of revocation share one collection:
 *  - a single token, by jti (logout)
 *  - every token of a user issued before `before` (password change, disable, role change)
 * Records expire automatically once no token they could match is still valid.
 */
export interface IAuthRevocation extends Document {
  jti?: string;
  userId?: string;
  before?: number; // unix milliseconds
  expiresAt: Date;
}

const AuthRevocationSchema = new Schema<IAuthRevocation>(
  {
    jti: { type: String, index: true, sparse: true },
    userId: { type: String, index: true, sparse: true },
    before: { type: Number },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

AuthRevocationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AuthRevocationModel = mongoose.model<IAuthRevocation>('AuthRevocation', AuthRevocationSchema);
