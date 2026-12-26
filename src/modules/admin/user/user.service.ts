import { userRepository, UserRepository } from './user.repository';
import { IUser, UserModel } from './user.model';
import { AppError } from '../../../common/errors/AppError';
import { escapeRegex } from '../../../common/utils/regex';
import { hashPassword, revokeUserSessions } from '../../../common/auth/password';
import { auditLog } from '../../../common/audit/audit.service';

type CreateUserInput = Partial<IUser> & { password?: string };

export interface ActorContext {
  id?: string;
  name?: string;
  role?: string;
}

export class UserService {
  constructor(private repo: UserRepository = userRepository) {}

  async createUser(data: CreateUserInput, actor?: ActorContext): Promise<IUser> {
    const { password, ...rest } = data;
    if (rest.username) {
      const existing = await this.repo.findByUsername(rest.username);
      if (existing) {
        throw AppError.badRequest(`Username '${rest.username}' is already in use`);
      }
    }
    const toSave: Partial<IUser> = { ...rest };
    if (password) {
      toSave.passwordHash = await hashPassword(password);
      toSave.passwordChangedAt = new Date();
      // An administrator chose this password: the user must replace it at first sign-in.
      toSave.mustChangePassword = true;
    }
    const user = await this.repo.create(toSave);
    await auditLog({ actor, action: 'user.create', entity: 'User', entityId: String(user._id), after: { username: user.username, role: user.role } });
    return user;
  }

  async getUsers(query: any): Promise<{ data: IUser[]; pagination: any }> {
    const page = query.page || 1;
    const limit = query.limit || 50;

    const filter: any = {};
    if (query.username) filter.username = { $regex: escapeRegex(query.username), $options: 'i' };
    if (query.empName) filter.empName = { $regex: escapeRegex(query.empName), $options: 'i' };
    if (query.role) filter.role = String(query.role);
    if (query.status) filter.status = String(query.status);

    const { users, total } = await this.repo.findAll(filter, { page, limit });
    return {
      data: users,
      pagination: {
        totalItems: total,
        currentPage: page,
        totalPages: Math.ceil(total / limit) || 1,
        pageSize: limit,
      },
    };
  }

  async getUserById(id: string): Promise<IUser> {
    const user = await this.repo.findById(id);
    if (!user) {
      throw AppError.notFound(`User with ID '${id}' not found`);
    }
    return user;
  }

  /** Refuses changes that would leave the system without an enabled administrator. */
  private async assertNotLastAdmin(user: IUser, next: Partial<IUser> | null): Promise<void> {
    if (user.role !== 'Admin' || user.status !== 'Enabled') return;
    const stillAdmin = next !== null && (next.role ?? user.role) === 'Admin' && (next.status ?? user.status) === 'Enabled';
    if (stillAdmin) return;
    const otherAdmins = await UserModel.countDocuments({ _id: { $ne: user._id }, role: 'Admin', status: 'Enabled' });
    if (otherAdmins === 0) {
      throw AppError.badRequest('At least one enabled administrator must remain');
    }
  }

  async updateUser(id: string, data: Partial<IUser>, actor?: ActorContext): Promise<IUser> {
    const current = await this.getUserById(id);
    if (data.username) {
      const existing = await this.repo.findByUsername(data.username);
      if (existing && existing._id.toString() !== id) {
        throw AppError.badRequest(`Username '${data.username}' is already in use`);
      }
    }
    await this.assertNotLastAdmin(current, data);
    // Passwords are only changed through the dedicated endpoints.
    const { passwordHash: _ph, ...safe } = data as any;
    const updated = await this.repo.update(id, safe);

    const privilegeChanged =
      (data.role && data.role !== current.role) ||
      (data.status && data.status !== current.status) ||
      (data.employeeId !== undefined && data.employeeId !== current.employeeId);
    if (privilegeChanged) await revokeUserSessions(id);

    await auditLog({
      actor,
      action: 'user.update',
      entity: 'User',
      entityId: id,
      before: { role: current.role, status: current.status, employeeId: current.employeeId },
      after: { role: updated!.role, status: updated!.status, employeeId: updated!.employeeId },
    });
    return updated!;
  }

  async updateUserStatus(id: string, status: 'Enabled' | 'Disabled', actor?: ActorContext): Promise<IUser> {
    return await this.updateUser(id, { status }, actor);
  }

  async setPassword(id: string, password: string, mustChangePassword = true, actor?: ActorContext): Promise<void> {
    await this.getUserById(id);
    await UserModel.findByIdAndUpdate(id, {
      passwordHash: await hashPassword(password),
      passwordChangedAt: new Date(),
      mustChangePassword,
      failedLoginAttempts: 0,
      $unset: { lockUntil: 1 },
    });
    await revokeUserSessions(id);
    await auditLog({ actor, action: 'user.password_reset', entity: 'User', entityId: id });
  }

  async deleteUser(id: string, actor?: ActorContext): Promise<void> {
    const current = await this.getUserById(id);
    if (actor?.id && actor.id === id) {
      throw AppError.badRequest('You cannot delete your own account');
    }
    await this.assertNotLastAdmin(current, null);
    await this.repo.delete(id);
    await revokeUserSessions(id);
    await auditLog({ actor, action: 'user.delete', entity: 'User', entityId: id, before: { username: current.username, role: current.role } });
  }
}

export const userService = new UserService();
