import { escapeRegex } from '../../../common/utils/regex';
import { performanceRepository, PerformanceRepository } from './performance.repository';
import { EmployeeModel } from '../employee.model';
import { AppError } from '../../../common/errors/AppError';
import { IPerformanceReview, IPerformanceTracker } from './performance.types';

export class PerformanceService {
  constructor(private repo: PerformanceRepository = performanceRepository) {}

  // Reviews
  async getReviews(filter: {
    employeeName?: string;
    reviewer?: string;
    reviewStatus?: string;
    jobTitle?: string;
    fromDate?: string;
    toDate?: string;
  }): Promise<IPerformanceReview[]> {
    const query: any = {};
    if (filter.employeeName) {
      query.employeeName = { $regex: escapeRegex(String(filter.employeeName)), $options: 'i' };
    }
    if (filter.reviewer) {
      query.reviewer = { $regex: escapeRegex(String(filter.reviewer)), $options: 'i' };
    }
    if (filter.reviewStatus && filter.reviewStatus !== 'All') {
      query.reviewStatus = filter.reviewStatus;
    }
    if (filter.jobTitle) {
      query.jobTitle = filter.jobTitle;
    }
    if (filter.fromDate) {
      query.dueDate = { $gte: filter.fromDate };
    }
    if (filter.toDate) {
      query.dueDate = { ...query.dueDate, $lte: filter.toDate };
    }
    return await this.repo.getReviews(query);
  }

  async createReview(data: Partial<IPerformanceReview>): Promise<IPerformanceReview> {
    let employee = null;
    if (data.employeeName) {
      employee = await EmployeeModel.findOne({ name: data.employeeName });
    }
    return await this.repo.createReview({
      ...data,
      employeeId: employee?.employeeId || data.employeeId,
      employeeRef: employee?._id,
    });
  }

  async updateReview(id: string, updates: Partial<IPerformanceReview>): Promise<IPerformanceReview> {
    const updated = await this.repo.updateReview(id, updates);
    if (!updated) throw AppError.notFound('Performance review not found');
    return updated;
  }

  // Trackers
  async getTrackers(filter: any = {}): Promise<IPerformanceTracker[]> {
    return await this.repo.getTrackers(filter);
  }

  async createTracker(data: Partial<IPerformanceTracker>): Promise<IPerformanceTracker> {
    return await this.repo.createTracker(data);
  }

}

export const performanceService = new PerformanceService();
