import { EmployeeModel } from '../employee.model';
import {
  ICustomReportCriteria,
  IDepartmentDistribution,
  IHeadcountReport,
  IHeadcountSummary,
  IOverviewReport,
  IPredictiveAnalytics,
  ITurnoverReport,
} from './employeeReport.types';

const ACTIVE = { isTerminated: { $ne: true } };

/** Fields a custom report may include. Personal identifiers beyond these are never exported here. */
export const CUSTOM_REPORT_FIELDS = [
  'employeeId',
  'name',
  'firstName',
  'lastName',
  'email',
  'department',
  'jobTitle',
  'subUnit',
  'location',
  'supervisor',
  'employmentStatus',
  'category',
  'gender',
  'nationality',
  'isTerminated',
  'createdAt',
] as const;

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);

async function countBy(field: string, match: Record<string, unknown> = ACTIVE): Promise<Record<string, number>> {
  const rows = await EmployeeModel.aggregate([
    { $match: match },
    { $group: { _id: `$${field}`, count: { $sum: 1 } } },
    { $sort: { count: -1 } },
  ]);
  const out: Record<string, number> = {};
  for (const r of rows) out[r._id ? String(r._id) : 'Unspecified'] = r.count;
  return out;
}

export class EmployeeReportService {
  async getHeadcountTurnover(): Promise<IHeadcountSummary> {
    const [totalActive, totalTerminated, categoryBreakdown] = await Promise.all([
      EmployeeModel.countDocuments(ACTIVE),
      EmployeeModel.countDocuments({ isTerminated: true }),
      countBy('category'),
    ]);
    const totalOverall = totalActive + totalTerminated;
    return {
      totalActive,
      retentionRate: totalOverall > 0 ? `${pct(totalActive, totalOverall).toFixed(1)}%` : null,
      averageTenure: null,
      categoryBreakdown: {
        staff: categoryBreakdown.staff || 0,
        probation: categoryBreakdown.probation || 0,
        training: categoryBreakdown.training || 0,
        interns: categoryBreakdown.interns || 0,
      },
    };
  }

  async getDepartmentDistribution(): Promise<IDepartmentDistribution[]> {
    const byDepartment = await countBy('department');
    const total = Object.values(byDepartment).reduce((a, b) => a + b, 0);
    return Object.entries(byDepartment).map(([department, count]) => ({
      department,
      count,
      percentage: `${Math.round(pct(count, total))}%`,
    }));
  }

  async getPredictiveAnalytics(): Promise<IPredictiveAnalytics> {
    return { available: false, flightRiskTier: null, lastUpdated: null, projectedSkillGaps: [] };
  }

  async getHeadcount(department?: string): Promise<IHeadcountReport> {
    const scope: Record<string, unknown> = department ? { department } : {};
    const active = { ...scope, ...ACTIVE };
    const [totalEmployees, activeEmployees, byDepartment, byJobTitle, byEmploymentStatus, byGender] = await Promise.all([
      EmployeeModel.countDocuments(scope),
      EmployeeModel.countDocuments(active),
      countBy('department', active),
      countBy('jobTitle', active),
      countBy('employmentStatus', active),
      countBy('gender', active),
    ]);
    return {
      totalEmployees,
      activeEmployees,
      terminatedEmployees: totalEmployees - activeEmployees,
      byDepartment,
      byJobTitle,
      byEmploymentStatus,
      byGender,
    };
  }

  async getTurnover(year: number = new Date().getFullYear()): Promise<ITurnoverReport> {
    const start = new Date(Date.UTC(year, 0, 1));
    const end = new Date(Date.UTC(year + 1, 0, 1));
    const [totalEmployees, newHiresCount, terminationsCount] = await Promise.all([
      EmployeeModel.countDocuments({}),
      EmployeeModel.countDocuments({ createdAt: { $gte: start, $lt: end } }),
      EmployeeModel.countDocuments({ isTerminated: true, updatedAt: { $gte: start, $lt: end } }),
    ]);
    const activeNow = await EmployeeModel.countDocuments(ACTIVE);
    const base = activeNow + terminationsCount;
    const turnoverRatePercent = pct(terminationsCount, base);
    return {
      year,
      totalEmployees,
      newHiresCount,
      terminationsCount,
      turnoverRatePercent,
      retentionRatePercent: base > 0 ? Math.round((100 - turnoverRatePercent) * 10) / 10 : 0,
    };
  }

  async getOverview(): Promise<IOverviewReport> {
    const [headcount, turnover] = await Promise.all([this.getHeadcount(), this.getTurnover()]);
    return { headcount, turnover, generatedAt: new Date().toISOString() };
  }

  async getCustomReport(criteria: ICustomReportCriteria): Promise<{ fields: string[]; count: number; rows: Record<string, unknown>[] }> {
    const allowed = new Set<string>(CUSTOM_REPORT_FIELDS);
    const requested = (criteria.fields || []).filter((f) => allowed.has(f));
    const fields = requested.length > 0 ? requested : ['employeeId', 'name', 'department', 'jobTitle', 'employmentStatus'];
    const filter: Record<string, unknown> = {};
    if (criteria.department) filter.department = criteria.department;
    if (criteria.jobTitle) filter.jobTitle = criteria.jobTitle;
    if (criteria.employmentStatus) filter.employmentStatus = criteria.employmentStatus;
    const projection = Object.fromEntries(fields.map((f) => [f, 1]));
    const rows = await EmployeeModel.find(filter, { ...projection, _id: 0 }).sort({ name: 1 }).limit(5000).lean();
    return { fields, count: rows.length, rows: rows as Record<string, unknown>[] };
  }
}

export const employeeReportService = new EmployeeReportService();
