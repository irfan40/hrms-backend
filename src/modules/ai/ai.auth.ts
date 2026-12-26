import { Request, Response, NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import { AppError } from '../../common/errors/AppError';

/**
 * AI routes use the application session (see common/middlewares/authMiddleware.ts).
 * This module only maps application roles onto the AI role vocabulary and guards routes.
 */
export interface IAIAuthUser {
  id: string;
  name: string;
  role: 'Admin' | 'HR_Manager' | 'Manager' | 'Employee';
  employeeId?: string;
  isVerified: boolean;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: IAIAuthUser;
    }
  }
}

const ROLE_MAP: Record<string, IAIAuthUser['role']> = {
  Admin: 'Admin',
  HR: 'HR_Manager',
  Manager: 'Manager',
  ESS: 'Employee',
};

/** Requires an authenticated session and derives the AI identity from it. Headers are never trusted. */
export const aiAuthMiddleware = (req: Request, _res: Response, next: NextFunction): void => {
  if (!req.user?.id || !req.user.role) {
    return next(AppError.unauthorized('Authentication required to access AI features'));
  }
  req.authUser = {
    id: req.user.id,
    name: req.user.name || req.user.username || 'User',
    role: ROLE_MAP[req.user.role] || 'Employee',
    employeeId: req.user.employeeId,
    isVerified: true,
  };
  next();
};

/** Role-based guard for sensitive AI routes. Admin always passes. */
export const aiRoleGuard = (allowedRoles: Array<IAIAuthUser['role']>) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const user = req.authUser;
    if (!user) return next(AppError.unauthorized('Authentication required to access this AI resource'));
    if (user.role === 'Admin' || allowedRoles.includes(user.role)) return next();
    next(AppError.forbidden(`Forbidden: this AI resource requires the ${allowedRoles.join(' or ')} role`));
  };
};

const isTestEnv = process.env.NODE_ENV === 'test';

/** Keyed by user, so one user cannot exhaust the quota of everyone behind the same IP. */
const userKey = (req: Request): string => req.user?.id || req.ip || 'anonymous';

export const aiChatRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: isTestEnv ? 10000 : 30,
  keyGenerator: userKey,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many AI chat requests. Please slow down and try again shortly.',
  },
});

export const aiSyncRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: isTestEnv ? 10000 : 5,
  keyGenerator: userKey,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many Knowledge Base sync requests. Please wait before re-synchronizing.',
  },
});
