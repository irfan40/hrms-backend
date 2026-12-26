import mongoose, { Schema, Document } from 'mongoose';
import { ROLES, Role } from '../../../common/auth/token';

export interface IUser extends Document {
  username: string;
  role: Role;
  empName: string;
  status: 'Enabled' | 'Disabled';
  email?: string;
  /** Employee record this login belongs to (Employee.employeeId). Required for self-service scoping. */
  employeeId?: string;
  passwordHash?: string;
  passwordChangedAt?: Date;
  mustChangePassword?: boolean;
  failedLoginAttempts: number;
  lockUntil?: Date;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    username: { type: String, required: true, unique: true, trim: true, index: true },
    // Least privilege by default: new accounts are self-service users unless a role is given.
    role: { type: String, required: true, enum: ROLES as unknown as string[], default: 'ESS' },
    empName: { type: String, required: true, trim: true, index: true },
    status: { type: String, required: true, enum: ['Enabled', 'Disabled'], default: 'Enabled', index: true },
    email: { type: String, trim: true, lowercase: true },
    employeeId: { type: String, trim: true, index: true, sparse: true },
    passwordHash: { type: String, select: false },
    passwordChangedAt: { type: Date },
    mustChangePassword: { type: Boolean, default: false },
    failedLoginAttempts: { type: Number, default: 0, select: false },
    lockUntil: { type: Date, select: false },
    lastLoginAt: { type: Date },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete (ret as any).passwordHash;
        delete (ret as any).failedLoginAttempts;
        delete (ret as any).lockUntil;
      },
    },
  }
);

export const UserModel = mongoose.model<IUser>('User', UserSchema);
