export interface IHeadcountSummary {
  totalActive: number;
  /** e.g. "96.4%"; null when there are no employee records yet. */
  retentionRate: string | null;
  /** Not tracked: employee records carry no hire date. */
  averageTenure: string | null;
  categoryBreakdown: { [key: string]: number };
}

export interface IDepartmentDistribution {
  department: string;
  count: number;
  percentage: string;
}

export interface IPredictiveAnalytics {
  /** Predictive models are not implemented; these stay empty rather than invented. */
  available: false;
  flightRiskTier: string | null;
  lastUpdated: string | null;
  projectedSkillGaps: Array<{ skill: string; demandTrend: string; urgency: string }>;
}

export interface IHeadcountReport {
  totalEmployees: number;
  activeEmployees: number;
  terminatedEmployees: number;
  byDepartment: Record<string, number>;
  byJobTitle: Record<string, number>;
  byEmploymentStatus: Record<string, number>;
  byGender: Record<string, number>;
}

export interface ITurnoverReport {
  year: number;
  totalEmployees: number;
  /** Employee records created during the year (records have no separate hire date). */
  newHiresCount: number;
  /** Records marked terminated and last changed during the year (no separate termination date). */
  terminationsCount: number;
  turnoverRatePercent: number;
  retentionRatePercent: number;
}

export interface IOverviewReport {
  headcount: IHeadcountReport;
  turnover: ITurnoverReport;
  generatedAt: string;
}

export interface ICustomReportCriteria {
  fields?: string[];
  department?: string;
  jobTitle?: string;
  employmentStatus?: string;
}
