import { UserModel, IUser } from '../admin/user/user.model';
import { AppError } from '../../common/errors/AppError';
import { config } from '../../common/config/env';
import { signAccessToken, Role } from '../../common/auth/token';
import { getDummyHash, hashPassword, revokeUserSessions, verifyPassword } from '../../common/auth/password';
import { AuthRevocationModel } from '../../common/auth/revocation.model';
import { auditLog } from '../../common/audit/audit.service';
import { logger } from '../../common/utils/logger';

export interface SessionUser {
  id: string;
  username: string;
  name: string;
  email?: string;
  role: Role;
  employeeId?: string;
  mustChangePassword: boolean;
}

export interface LoginResult {
  token: string;
  expiresAt: string;
  user: SessionUser;
}

const toSessionUser = (u: IUser): SessionUser => ({
  id: String(u._id),
  username: u.username,
  name: u.empName,
  email: u.email,
  role: u.role,
  employeeId: u.employeeId,
  mustChangePassword: !!u.mustChangePassword,
});

const issue = (u: IUser): LoginResult => {
  const { token, claims } = signAccessToken({
    sub: String(u._id),
    username: u.username,
    name: u.empName,
    role: u.role,
    email: u.email,
    employeeId: u.employeeId,
    ...(u.mustChangePassword ? { pwc: true } : {}),
  });
  return { token, expiresAt: new Date(claims.exp * 1000).toISOString(), user: toSessionUser(u) };
};

const INVALID = 'Invalid username or password';

export class AuthService {
  async login(identifier: string, password: string, ctx: { ip?: string; requestId?: string } = {}): Promise<LoginResult> {
    const id = identifier.trim();
    const user = await UserModel.findOne({
      $or: [{ username: id }, { email: id.toLowerCase() }],
    }).select('+passwordHash +failedLoginAttempts +lockUntil');

    if (!user || !user.passwordHash) {
      await verifyPassword(password, await getDummyHash());
      await auditLog({ action: 'auth.login_failed', entity: 'User', meta: { identifier: id, reason: 'unknown_or_no_password' }, ...ctx });
      throw AppError.unauthorized(INVALID);
    }

    if (user.lockUntil && user.lockUntil.getTime() > Date.now()) {
      await auditLog({ action: 'auth.login_locked', entity: 'User', entityId: user.id, ...ctx });
      throw new AppError('Account temporarily locked after repeated failed sign-ins. Try again later.', 423);
    }

    const ok = await verifyPassword(password, user.passwordHash);
    if (!ok) {
      const attempts = (user.failedLoginAttempts || 0) + 1;
      const update: Record<string, unknown> = { failedLoginAttempts: attempts };
      if (attempts >= config.AUTH_MAX_FAILED_ATTEMPTS) {
        update.lockUntil = new Date(Date.now() + config.AUTH_LOCKOUT_MINUTES * 60 * 1000);
        update.failedLoginAttempts = 0;
      }
      await UserModel.updateOne({ _id: user._id }, update);
      await auditLog({ action: 'auth.login_failed', entity: 'User', entityId: user.id, meta: { reason: 'bad_password', attempts }, ...ctx });
      throw AppError.unauthorized(INVALID);
    }

    if (user.status !== 'Enabled') {
      await auditLog({ action: 'auth.login_failed', entity: 'User', entityId: user.id, meta: { reason: 'disabled' }, ...ctx });
      throw AppError.forbidden('This account is disabled');
    }

    await UserModel.updateOne(
      { _id: user._id },
      { failedLoginAttempts: 0, lastLoginAt: new Date(), $unset: { lockUntil: 1 } }
    );
    await auditLog({ actor: { id: user.id, name: user.empName, role: user.role }, action: 'auth.login', entity: 'User', entityId: user.id, ...ctx });
    return issue(user);
  }

  async me(userId: string): Promise<SessionUser> {
    const user = await UserModel.findById(userId);
    if (!user || user.status !== 'Enabled') throw AppError.unauthorized('Session is no longer valid');
    return toSessionUser(user);
  }

  async logout(tokenId: string | undefined, tokenExp: number | undefined, actor?: { id?: string; name?: string; role?: string }): Promise<void> {
    if (!tokenId || !tokenExp) return;
    await AuthRevocationModel.create({ jti: tokenId, expiresAt: new Date((tokenExp + 60) * 1000) });
    await auditLog({ actor, action: 'auth.logout', entity: 'User', entityId: actor?.id });
  }

  async changeOwnPassword(userId: string, currentPassword: string, newPassword: string): Promise<LoginResult> {
    const user = await UserModel.findById(userId).select('+passwordHash');
    if (!user || !user.passwordHash) throw AppError.unauthorized('Session is no longer valid');
    if (!(await verifyPassword(currentPassword, user.passwordHash))) {
      throw AppError.badRequest('Current password is incorrect');
    }
    if (currentPassword === newPassword) {
      throw AppError.badRequest('The new password must differ from the current one');
    }
    user.passwordHash = await hashPassword(newPassword);
    user.passwordChangedAt = new Date();
    user.mustChangePassword = false;
    await user.save();
    await revokeUserSessions(user.id);
    await auditLog({ actor: { id: user.id, name: user.empName, role: user.role }, action: 'auth.password_change', entity: 'User', entityId: user.id });
    // Make sure the replacement token is issued after the revocation cut-off.
    await new Promise((r) => setTimeout(r, 2));
    return issue(user);
  }

  /**
   * Exchanges a LetGetIn launch token for an HRMS session. The token is verified server-side
   * with LetGetIn; the LetGetIn account must match an existing, enabled HRMS user by email or
   * username. Accounts are never created from an external token.
   */
  async exchangeLetGetInToken(launchToken: string): Promise<LoginResult & { letgetin: Record<string, unknown> }> {
    if (!config.LETGETIN_API_URL) throw new AppError('LetGetIn sign-in is not configured on this server', 503);
    const base = config.LETGETIN_API_URL.replace(/\/$/, '');
    let body: any;
    try {
      const res = await fetch(`${base}/recruiter/huremaso/verify-token?token=${encodeURIComponent(launchToken)}`, {
        signal: AbortSignal.timeout(8000),
      });
      body = await res.json();
    } catch (err) {
      logger.warn('letgetin_verify_failed', { error: (err as Error).message });
      throw new AppError('Could not reach LetGetIn to verify the launch session', 502);
    }

    if (!body?.success || !body?.data?.valid) {
      const reason = body?.data?.reason;
      const err = new AppError(body?.data?.message || 'LetGetIn launch session is invalid or expired', 401);
      (err as any).code = reason === 'trial_expired' ? 'TRIAL_EXPIRED' : 'LETGETIN_INVALID';
      throw err;
    }

    const session = (body.data.data || {}) as Record<string, any>;
    const email = typeof session.email === 'string' ? session.email.toLowerCase() : undefined;
    const username = typeof session.username === 'string' ? session.username : undefined;
    if (!email && !username) throw AppError.forbidden('LetGetIn session does not identify a user');

    const or: Record<string, string>[] = [];
    if (email) or.push({ email });
    if (username) or.push({ username });
    const user = await UserModel.findOne({ $or: or });
    if (!user || user.status !== 'Enabled') {
      throw AppError.forbidden('No enabled HRMS account is linked to this LetGetIn user');
    }

    await auditLog({ actor: { id: user.id, name: user.empName, role: user.role }, action: 'auth.login_letgetin', entity: 'User', entityId: user.id });
    return {
      ...issue(user),
      letgetin: {
        orgName: session.orgName,
        status: session.status,
        trialExpiresAt: session.trialExpiresAt,
      },
    };
  }

  /** Creates the first administrator from env vars when no Admin exists. Idempotent. */
  async ensureBootstrapAdmin(): Promise<void> {
    const anyAdmin = await UserModel.exists({ role: 'Admin', status: 'Enabled' });
    if (anyAdmin) return;
    if (!config.BOOTSTRAP_ADMIN_USERNAME || !config.BOOTSTRAP_ADMIN_PASSWORD) {
      logger.warn('no_admin_user', {
        hint: 'Set BOOTSTRAP_ADMIN_USERNAME and BOOTSTRAP_ADMIN_PASSWORD to create the first administrator',
      });
      return;
    }
    const existing = await UserModel.findOne({ username: config.BOOTSTRAP_ADMIN_USERNAME });
    const passwordHash = await hashPassword(config.BOOTSTRAP_ADMIN_PASSWORD);
    if (existing) {
      existing.role = 'Admin';
      existing.status = 'Enabled';
      existing.passwordHash = passwordHash;
      existing.mustChangePassword = true;
      await existing.save();
    } else {
      await UserModel.create({
        username: config.BOOTSTRAP_ADMIN_USERNAME,
        empName: config.BOOTSTRAP_ADMIN_NAME,
        email: config.BOOTSTRAP_ADMIN_EMAIL,
        role: 'Admin',
        status: 'Enabled',
        passwordHash,
        passwordChangedAt: new Date(),
        mustChangePassword: true,
      });
    }
    await auditLog({ action: 'auth.bootstrap_admin', entity: 'User', meta: { username: config.BOOTSTRAP_ADMIN_USERNAME } });
    logger.info('bootstrap_admin_created', { username: config.BOOTSTRAP_ADMIN_USERNAME });
  }
}

export const authService = new AuthService();
