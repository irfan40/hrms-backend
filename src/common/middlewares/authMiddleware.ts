import { Request, Response, NextFunction } from 'express';
import { AppError } from '../errors/AppError';
import { verifyAccessToken, Role } from '../auth/token';
import { AuthRevocationModel } from '../auth/revocation.model';

/** Paths reachable without a token. Everything else requires a valid bearer token. */
const PUBLIC_PATHS = new Set<string>([
  '/health',
  '/health/live',
  '/health/ready',
  '/api/v1/auth/login',
  '/api/v1/auth/letgetin',
]);

const extractBearer = (req: Request): string | null => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
};

/**
 * Authenticates every request with a signed access token.
 * Identity headers such as x-user-id / x-user-role are ignored entirely.
 */
export const authMiddleware = async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
  try {
    if (req.method === 'OPTIONS' || PUBLIC_PATHS.has(req.path)) return next();

    const token = extractBearer(req);
    if (!token) return next(AppError.unauthorized('Authentication required'));

    const claims = verifyAccessToken(token);
    if (!claims) return next(AppError.unauthorized('Invalid or expired session'));

    const revoked = await AuthRevocationModel.exists({
      $or: [{ jti: claims.jti }, { userId: claims.sub, before: { $gt: claims.iatMs } }],
    });
    if (revoked) return next(AppError.unauthorized('Session has been revoked'));

    // A temporary password (new account or admin reset) must be replaced before anything else.
    if (claims.pwc && !req.path.startsWith('/api/v1/auth/')) {
      const err = AppError.forbidden('Change your temporary password to continue');
      (err as AppError & { code?: string }).code = 'PASSWORD_CHANGE_REQUIRED';
      return next(err);
    }

    req.user = {
      id: claims.sub,
      username: claims.username,
      name: claims.name,
      email: claims.email,
      role: claims.role,
      employeeId: claims.employeeId,
      tokenId: claims.jti,
      tokenExp: claims.exp,
    };
    next();
  } catch (err) {
    next(err);
  }
};

/** Restricts a route to the given roles. Admin always passes. */
export const requireRole = (...roles: Role[]) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const role = req.user?.role as Role | undefined;
    if (!role) return next(AppError.unauthorized('Authentication required'));
    if (role === 'Admin' || roles.includes(role)) return next();
    next(AppError.forbidden('You do not have permission to perform this action'));
  };
};

/**
 * Role policy for a whole route group: `read` roles may use safe methods (GET/HEAD),
 * `write` roles may use every method. Admin always passes.
 */
export const routePolicy = (policy: { read: Role[]; write: Role[] }) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const role = req.user?.role as Role | undefined;
    if (!role) return next(AppError.unauthorized('Authentication required'));
    if (role === 'Admin') return next();
    const isRead = req.method === 'GET' || req.method === 'HEAD';
    const allowed = isRead ? [...policy.read, ...policy.write] : policy.write;
    if (allowed.includes(role)) return next();
    next(AppError.forbidden('You do not have permission to perform this action'));
  };
};
