import { ReplacementRepository, replacementRepository } from './replacement.repository';
import {
  CreateReplacementDTO,
  ReplacementQueryParams,
  IReplacement,
  IReplacementMetrics,
} from './replacement.types';
import { EmployeeModel } from '../../employee/employee.model';
import { AppError } from '../../../common/errors/AppError';

export class ReplacementService {
  constructor(private repo: ReplacementRepository = replacementRepository) {}

  async createReplacement(dto: CreateReplacementDTO): Promise<IReplacement> {
    if (!dto.originalEmployeeId || !dto.substituteEmployeeId) {
      throw new AppError('originalEmployeeId and substituteEmployeeId are required', 400);
    }
    if (String(dto.originalEmployeeId) === String(dto.substituteEmployeeId)) {
      throw new AppError('The substitute must be a different employee', 400);
    }
    const [orig, sub] = await Promise.all([
      EmployeeModel.findById(dto.originalEmployeeId),
      EmployeeModel.findById(dto.substituteEmployeeId),
    ]);
    if (!orig || !sub) throw new AppError('Employee not found', 404);
    const nameOf = (e: any) => e.name || `${e.firstName || ''} ${e.lastName || ''}`.trim();
    const shiftDate = dto.shiftDate || (dto as any).workDate || (dto as any).claimDate;
    if (!shiftDate) throw new AppError('shiftDate is required', 400);

    const created = await this.repo.create({
      originalEmployeeId: dto.originalEmployeeId,
      originalEmployeeName: nameOf(orig),
      substituteEmployeeId: dto.substituteEmployeeId,
      substituteEmployeeName: nameOf(sub),
      department: orig.department || dto.department || '',
      shiftDate,
      shiftTime: dto.shiftTime,
      shift: dto.shift,
      reason: dto.reason,
      status: dto.status || 'Pending',
      daysEarned: (dto as any).daysEarned,
      hoursWorked: (dto as any).hoursWorked,
      expiryDate: (dto as any).expiryDate,
    } as any);

    return created.toJSON() as unknown as IReplacement;
  }

  async getReplacementById(id: string): Promise<IReplacement> {
    const item = await this.repo.findById(id);
    if (!item) {
      throw new AppError('Replacement request not found', 404);
    }
    return item.toJSON() as unknown as IReplacement;
  }

  async updateStatus(
    id: string,
    status: IReplacement['status'],
    approverName = 'Manager',
    comments?: string
  ): Promise<IReplacement> {
    const item = await this.repo.findById(id);
    if (!item) {
      throw new AppError('Replacement request not found', 404);
    }

    const updated = await this.repo.update(id, {
      status,
      approverName,
      approvedAt: status === 'Approved' ? new Date() : undefined,
      comments,
    });

    return updated!.toJSON() as unknown as IReplacement;
  }

  async deleteReplacement(id: string): Promise<void> {
    const deleted = await this.repo.delete(id);
    if (!deleted) {
      throw new AppError('Replacement request not found', 404);
    }
  }

  async getMetrics(): Promise<IReplacementMetrics> {
    return this.repo.getMetrics();
  }

  async getAllReplacements(params: ReplacementQueryParams) {
    const { items, total } = await this.repo.findAll(params);
    return {
      items: items.map((i) => i.toJSON() as unknown as IReplacement),
      total,
      page: Number(params.page) || 1,
      limit: Number(params.limit) || 50,
    };
  }
}

export const replacementService = new ReplacementService();
