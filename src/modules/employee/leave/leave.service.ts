import mongoose from 'mongoose';
import { leaveRepository, LeaveRepository } from './leave.repository';
import { EmployeeModel } from '../employee.model';
import { AppError } from '../../../common/errors/AppError';
import { escapeRegex } from '../../../common/utils/regex';
import { auditLog } from '../../../common/audit/audit.service';
import {
  ILeaveRequest,
  ILeaveBalance,
  ILeaveEntitlement,
  ILeavePeriodConfig,
  ILeaveTypeConfig,
  IWorkWeekConfig,
  IHoliday,
} from './leave.types';

/** Who is acting. Self-service roles are limited to their own linked employee record. */
export interface LeaveActor {
  id?: string;
  name?: string;
  role?: string;
  employeeId?: string;
}

type LeaveStatus = ILeaveRequest['status'];

const APPROVER_ROLES = new Set(['Admin', 'HR', 'Manager']);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_RANGE_DAYS = 366;
const DAY_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;

/** Allowed status changes. Rejected and Cancelled are final. */
const TRANSITIONS: Record<LeaveStatus, LeaveStatus[]> = {
  Pending: ['Approved', 'Rejected', 'Cancelled'],
  Approved: ['Cancelled'],
  Rejected: [],
  Cancelled: [],
};

const isApprover = (actor?: LeaveActor): boolean => !actor?.role || APPROVER_ROLES.has(actor.role);
const isSelfService = (actor?: LeaveActor): boolean => !!actor?.role && !APPROVER_ROLES.has(actor.role);
const today = (): string => new Date().toISOString().split('T')[0];

const parseIsoDate = (value: string, field: string): Date => {
  if (!ISO_DATE.test(value)) throw AppError.badRequest(`${field} must be a date in YYYY-MM-DD format`);
  const d = new Date(`${value}T00:00:00Z`);
  if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) throw AppError.badRequest(`${field} is not a valid date`);
  return d;
};

export class LeaveService {
  constructor(private repo: LeaveRepository = leaveRepository) {}

  /**
   * Working days in [fromDate, toDate], using the configured work week (Full Day = 1,
   * Half Day = 0.5, Non-working Day = 0) and holidays (a full-day holiday removes the day,
   * a half-day holiday removes half). Annual holidays match on month and day.
   */
  async calculateWorkingDays(fromDate: string, toDate: string): Promise<number> {
    const start = parseIsoDate(fromDate, 'fromDate');
    const end = parseIsoDate(toDate, 'toDate');
    if (start > end) throw AppError.badRequest('Start date cannot be after end date');
    const spanDays = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
    if (spanDays > MAX_RANGE_DAYS) throw AppError.badRequest('A single leave request cannot exceed one year');

    const [workWeek, holidays] = await Promise.all([this.repo.getWorkWeek(), this.repo.getHolidays({})]);
    const weight = (v: unknown): number => (v === 'Full Day' ? 1 : v === 'Half Day' ? 0.5 : 0);

    const exact = new Map<string, number>();
    const annual = new Map<string, number>();
    for (const h of holidays) {
      const off = h.dayType === 'Half Day' ? 0.5 : 1;
      if (h.repeatsAnnually && typeof h.date === 'string') annual.set(h.date.slice(5, 10), off);
      else exact.set(h.date, off);
    }

    let total = 0;
    for (let i = 0; i < spanDays; i++) {
      const d = new Date(start.getTime() + i * 86_400_000);
      const iso = d.toISOString().slice(0, 10);
      let day = weight((workWeek as any)[DAY_KEYS[d.getUTCDay()]]);
      if (day === 0) continue;
      const off = exact.get(iso) ?? annual.get(iso.slice(5, 10)) ?? 0;
      day = Math.max(0, day - off);
      total += day;
    }
    return total;
  }

  /** Resolves the employee a request is about. Self-service users always resolve to themselves. */
  private async resolveEmployee(input: { employeeId?: string; employeeName?: string }, actor?: LeaveActor) {
    if (isSelfService(actor)) {
      if (!actor!.employeeId) throw AppError.forbidden('Your account is not linked to an employee record');
      input = { employeeId: actor!.employeeId };
    }

    let employee: any = null;
    if (input.employeeId) {
      const id = String(input.employeeId);
      employee = mongoose.isValidObjectId(id)
        ? await EmployeeModel.findOne({ $or: [{ employeeId: id }, { _id: id }] })
        : await EmployeeModel.findOne({ employeeId: id });
    } else if (input.employeeName) {
      const matches = await EmployeeModel.find({ name: String(input.employeeName) }).limit(2);
      if (matches.length > 1) throw AppError.badRequest('More than one employee has this name; specify employeeId');
      employee = matches[0] || null;
    }
    if (!employee) throw AppError.notFound('Employee not found');
    if (employee.isTerminated) throw AppError.badRequest('Leave cannot be recorded for a terminated employee');
    const name = employee.name || `${employee.firstName || ''} ${employee.lastName || ''}`.trim();
    return { employee, name };
  }

  /** The employee name a self-service user may see, or undefined for approvers (no restriction). */
  private async ownNameFilter(actor?: LeaveActor): Promise<string | undefined> {
    if (!isSelfService(actor)) return undefined;
    const { name } = await this.resolveEmployee({}, actor);
    return name;
  }

  // --- Requests ---
  async createRequest(
    data: {
      employeeId?: string;
      employeeName?: string;
      department?: string;
      leaveType: string;
      fromDate: string;
      toDate: string;
      comments?: string;
    },
    actor?: LeaveActor
  ): Promise<ILeaveRequest> {
    const { employee, name } = await this.resolveEmployee(data, actor);
    await this.assertLeaveType(data.leaveType);
    const days = await this.calculateWorkingDays(data.fromDate, data.toDate);
    if (days <= 0) throw AppError.badRequest('The selected dates contain no working days');

    const overlapping = await this.repo.findOverlappingRequests(name, data.fromDate, data.toDate);
    if (overlapping.length > 0) {
      throw AppError.badRequest('Leave request overlaps with an existing leave application');
    }

    // Pending requests reserve balance, so two requests cannot together exceed it.
    const balances = await this.computeBalances(name);
    const target = balances.find((b) => b.leaveType.toLowerCase() === data.leaveType.toLowerCase());
    if (target && target.balance < days) {
      throw AppError.badRequest(`Insufficient leave balance. Available: ${target.balance}, Requested: ${days}`);
    }

    const created = await this.repo.createRequest({
      employeeId: employee.employeeId || '',
      employeeRef: employee._id,
      employeeName: name,
      department: employee.department || data.department || '',
      leaveType: data.leaveType,
      fromDate: data.fromDate,
      toDate: data.toDate,
      numberOfDays: days,
      status: 'Pending',
      comments: data.comments || '',
      dateRequested: today(),
      requestedBy: actor?.id,
    } as Partial<ILeaveRequest>);
    await auditLog({ actor, action: 'leave.request', entity: 'LeaveRequest', entityId: (created as any).id, after: { employeeName: name, days, leaveType: data.leaveType } });
    return created;
  }

  async getRequests(filter: any = {}, actor?: LeaveActor): Promise<ILeaveRequest[]> {
    const query: any = {};
    const own = await this.ownNameFilter(actor);
    if (own) {
      query.employeeName = own;
    } else if (typeof filter.employeeName === 'string' && filter.employeeName) {
      query.employeeName = { $regex: escapeRegex(filter.employeeName), $options: 'i' };
    }
    if (typeof filter.leaveType === 'string' && filter.leaveType && filter.leaveType !== 'All') query.leaveType = filter.leaveType;
    if (typeof filter.status === 'string' && filter.status && filter.status !== 'All') query.status = filter.status;
    if (typeof filter.fromDate === 'string' && filter.fromDate) query.fromDate = { $gte: filter.fromDate };
    if (typeof filter.toDate === 'string' && filter.toDate) query.toDate = { $lte: filter.toDate };
    return await this.repo.findRequests(query);
  }

  async updateRequestStatus(
    id: string,
    status: 'Approved' | 'Rejected' | 'Cancelled',
    comments?: string,
    actor?: LeaveActor
  ): Promise<ILeaveRequest> {
    const request = await this.repo.findRequestById(id);
    if (!request) throw AppError.notFound('Leave request not found');

    if (!TRANSITIONS[request.status].includes(status)) {
      throw AppError.badRequest(`A ${request.status.toLowerCase()} leave request cannot be marked ${status}`);
    }

    const ownName = await this.ownNameFilter(actor);
    if (ownName !== undefined) {
      // Self-service: only cancel your own request, and only before it has started.
      if (request.employeeName !== ownName) throw AppError.notFound('Leave request not found');
      if (status !== 'Cancelled') throw AppError.forbidden('Only an approver can approve or reject leave');
      if (request.status === 'Approved' && request.fromDate <= today()) {
        throw AppError.badRequest('Leave that has already started cannot be cancelled; contact HR');
      }
    } else if (status !== 'Cancelled' && isApprover(actor) && actor?.employeeId) {
      // Approvers may not decide on their own leave.
      const self = await EmployeeModel.findOne({ employeeId: actor.employeeId }).lean();
      const selfName = self ? (self as any).name || `${(self as any).firstName || ''} ${(self as any).lastName || ''}`.trim() : undefined;
      if (selfName && selfName === request.employeeName) {
        throw AppError.forbidden('You cannot approve or reject your own leave request');
      }
    }

    // Pending requests already reserve their days (see computeBalances), so approval cannot overdraw.

    const updateData: Partial<ILeaveRequest> & Record<string, unknown> = {
      status,
      decidedBy: actor?.id,
      decidedByName: actor?.name,
      decidedAt: new Date(),
    };
    if (comments) updateData.comments = comments;

    const updated = await this.repo.updateRequest(id, updateData as Partial<ILeaveRequest>);
    await auditLog({
      actor,
      action: `leave.${status.toLowerCase()}`,
      entity: 'LeaveRequest',
      entityId: id,
      before: { status: request.status },
      after: { status },
    });
    return updated!;
  }

  async assignLeave(
    data: { employeeId?: string; employeeName: string; leaveType: string; fromDate: string; toDate: string; comment?: string },
    actor?: LeaveActor
  ): Promise<ILeaveRequest> {
    const { employee, name } = await this.resolveEmployee(data, actor);
    await this.assertLeaveType(data.leaveType);
    const days = await this.calculateWorkingDays(data.fromDate, data.toDate);
    if (days <= 0) throw AppError.badRequest('The selected dates contain no working days');

    const overlapping = await this.repo.findOverlappingRequests(name, data.fromDate, data.toDate);
    if (overlapping.length > 0) {
      throw AppError.badRequest('Assigned leave overlaps with an existing leave');
    }

    const created = await this.repo.createRequest({
      employeeId: employee.employeeId || '',
      employeeRef: employee._id,
      employeeName: name,
      department: employee.department || '',
      leaveType: data.leaveType,
      fromDate: data.fromDate,
      toDate: data.toDate,
      numberOfDays: days,
      status: 'Approved',
      comments: data.comment || '',
      dateRequested: today(),
      requestedBy: actor?.id,
      decidedBy: actor?.id,
      decidedByName: actor?.name,
      decidedAt: new Date(),
    } as Partial<ILeaveRequest>);
    await auditLog({ actor, action: 'leave.assign', entity: 'LeaveRequest', entityId: (created as any).id, after: { employeeName: name, days } });
    return created;
  }

  private async assertLeaveType(name: string): Promise<void> {
    const types = await this.repo.getLeaveTypes();
    if (!types.some((t) => t.name.toLowerCase() === String(name).toLowerCase())) {
      throw AppError.badRequest(`Unknown leave type '${name}'`);
    }
  }

  // --- Balances ---
  async getBalances(employeeName?: string, actor?: LeaveActor): Promise<ILeaveBalance[]> {
    const own = await this.ownNameFilter(actor);
    return this.computeBalances(own ?? (typeof employeeName === 'string' ? employeeName : undefined));
  }

  /**
   * balance = entitled - approved - pending. Entitlement is the sum of the employee's own and
   * organisation-wide (bulk) entitlements for the type, or the type's configured days per year.
   */
  private async computeBalances(employeeName?: string): Promise<ILeaveBalance[]> {
    const leaveTypes = await this.repo.getLeaveTypes();
    const entitlementQuery: any = employeeName ? { employeeName: { $in: [employeeName, ''] } } : {};
    const requestQuery: any = employeeName ? { employeeName } : {};

    const entitlements = await this.repo.findEntitlements(entitlementQuery);
    const requests = await this.repo.findRequests(requestQuery);
    const now = new Date();

    return leaveTypes.map((lt) => {
      const sameType = (t: string) => t.toLowerCase() === lt.name.toLowerCase();
      const typeEntitlements = entitlements.filter((e) => sameType(e.leaveType));
      const entitled = typeEntitlements.length > 0
        ? typeEntitlements.reduce((acc, curr) => acc + curr.days, 0)
        : (lt.daysPerYear ?? 0);

      const typeRequests = requests.filter((r) => sameType(r.leaveType));
      const sum = (rs: ILeaveRequest[]) => rs.reduce((acc, curr) => acc + curr.numberOfDays, 0);
      const pending = sum(typeRequests.filter((r) => r.status === 'Pending'));
      const approved = typeRequests.filter((r) => r.status === 'Approved');
      const scheduled = sum(approved.filter((r) => new Date(r.fromDate) > now));
      const taken = sum(approved.filter((r) => new Date(r.fromDate) <= now));

      return {
        leaveType: lt.name,
        entitled,
        pending,
        scheduled,
        taken,
        balance: Math.max(0, entitled - sum(approved) - pending),
      };
    });
  }

  // --- Entitlements ---
  async addEntitlement(
    data: { targetType: 'individual' | 'multiple'; employeeName?: string; leaveType: string; leavePeriod: string; entitlement: number },
    actor?: LeaveActor
  ): Promise<ILeaveEntitlement> {
    const [validFrom, validTo] = data.leavePeriod.includes(' - ')
      ? data.leavePeriod.split(' - ')
      : [data.leavePeriod, data.leavePeriod];

    await this.assertLeaveType(data.leaveType);
    let employee: any = null;
    let employeeName = '';
    if (data.targetType === 'individual') {
      const resolved = await this.resolveEmployee({ employeeName: data.employeeName });
      employee = resolved.employee;
      employeeName = resolved.name;
    }

    const created = await this.repo.createEntitlement({
      employeeId: employee?.employeeId || '',
      employeeRef: employee?._id,
      employeeName,
      leaveType: data.leaveType,
      entitlementType: data.targetType === 'individual' ? 'Added' : 'Bulk',
      validFrom,
      validTo,
      days: data.entitlement,
    });
    await auditLog({ actor, action: 'leave.entitlement', entity: 'LeaveEntitlement', entityId: (created as any).id, after: { employeeName, days: data.entitlement, leaveType: data.leaveType } });
    return created;
  }

  async getEntitlements(filter: any = {}): Promise<ILeaveEntitlement[]> {
    const query: any = {};
    if (typeof filter.employeeName === 'string' && filter.employeeName) {
      query.employeeName = { $regex: escapeRegex(filter.employeeName), $options: 'i' };
    }
    if (typeof filter.leaveType === 'string' && filter.leaveType) query.leaveType = filter.leaveType;
    return await this.repo.findEntitlements(query);
  }

  // --- Reports ---
  async getLeaveUsageReport(leaveType?: string): Promise<any[]> {
    const balances = await this.computeBalances();
    const filtered = leaveType
      ? balances.filter((b) => b.leaveType.toLowerCase() === leaveType.toLowerCase())
      : balances;

    return filtered.map((b, idx) => ({
      id: `RPT-${idx + 1}`,
      leaveType: b.leaveType,
      leaveEntitlementDays: b.entitled,
      leavePendingApprovals: b.pending,
      leaveScheduledDays: b.scheduled,
      leaveTakenDays: b.taken,
      leaveBalanceDays: b.balance,
    }));
  }

  // --- Configurations ---
  async getLeavePeriod(): Promise<ILeavePeriodConfig> {
    return await this.repo.getLeavePeriod();
  }

  async saveLeavePeriod(data: Partial<ILeavePeriodConfig>): Promise<ILeavePeriodConfig> {
    return await this.repo.saveLeavePeriod(data);
  }

  async getLeaveTypes(): Promise<ILeaveTypeConfig[]> {
    return await this.repo.getLeaveTypes();
  }

  async createLeaveType(name: string, daysPerYear?: number): Promise<ILeaveTypeConfig> {
    return await this.repo.createLeaveType({ name, daysPerYear });
  }

  async updateLeaveType(id: string, name: string): Promise<ILeaveTypeConfig> {
    const updated = await this.repo.updateLeaveType(id, { name });
    if (!updated) throw AppError.notFound('Leave type not found');
    return updated;
  }

  async deleteLeaveType(id: string): Promise<void> {
    const deleted = await this.repo.deleteLeaveType(id);
    if (!deleted) throw AppError.notFound('Leave type not found');
  }

  async getWorkWeek(): Promise<IWorkWeekConfig> {
    return await this.repo.getWorkWeek();
  }

  async saveWorkWeek(data: Partial<IWorkWeekConfig>): Promise<IWorkWeekConfig> {
    return await this.repo.saveWorkWeek(data);
  }

  // --- Holidays ---
  async getHolidays(fromDate?: string, toDate?: string): Promise<IHoliday[]> {
    const query: any = {};
    if (typeof fromDate === 'string' && fromDate) query.date = { $gte: fromDate };
    if (typeof toDate === 'string' && toDate) query.date = { ...query.date, $lte: toDate };
    return await this.repo.getHolidays(query);
  }

  async createHoliday(data: Partial<IHoliday>): Promise<IHoliday> {
    return await this.repo.createHoliday(data);
  }

  async updateHoliday(id: string, data: Partial<IHoliday>): Promise<IHoliday> {
    const updated = await this.repo.updateHoliday(id, data);
    if (!updated) throw AppError.notFound('Holiday not found');
    return updated;
  }

  async deleteHoliday(id: string): Promise<void> {
    const deleted = await this.repo.deleteHoliday(id);
    if (!deleted) throw AppError.notFound('Holiday not found');
  }
}

export const leaveService = new LeaveService();
