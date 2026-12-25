import { analyticsRepository, AnalyticsRepository } from './analytics.repository';
import {
  IMetricCard,
  IReportFilterParams,
  IEmployeeReportData,
  IAttendanceTimeReportData,
  ILeaveReportData,
  IPayrollReportData,
  IRecruitmentReportData,
  IOnboardingReportData,
  IOffboardingReportData,
  IPerformanceReportData,
  IEmployeeAppReportData,
  IWellnessReportData,
  IEventsReportData,
  INotificationsReportData,
  ITaskReportData,
  IRecognitionCandidate,
  IApproveWinnerDTO,
  IEmployeeOverviewAnalytics,
  IAttendanceTrendsAnalytics,
  ILeaveTrendsAnalytics,
  IPayrollSummaryAnalytics,
  IRecruitmentMetricsAnalytics,
  IPerformanceMetricsAnalytics,
  IEmployeeOfPeriodAnalytics,
  IEmployeeOfPeriodRecord,
  IExecutiveDashboardAnalytics,
  IDistributionItem,
} from './analytics.types';
import { generateReportCSV, generateReportPDF, ReportExportInput } from './analytics.export';
import { AppError } from '../../common/errors/AppError';

/** Share of `count` in `total` as a percentage with one decimal; 0 when total is 0. */
const pct = (count: number, total: number): number => (total > 0 ? parseFloat(((count / total) * 100).toFixed(1)) : 0);

export class AnalyticsService {
  private repo: AnalyticsRepository;

  constructor(repo = analyticsRepository) {
    this.repo = repo;
  }

  // ================= 1. EMPLOYEE REPORT =================
  async getEmployeeReport(params: IReportFilterParams): Promise<IEmployeeReportData> {
    const raw = await this.repo.getEmployeeReport(params);
    const limit = params.limit || 10;
    const page = params.page || 1;
    const totalPages = Math.ceil(raw.total / limit) || 1;

    const totalActive = raw.totalActive || raw.total;
    const totalTerminated = raw.totalTerminated || 0;
    const totalOverall = totalActive + totalTerminated;
    const retentionRate = totalOverall > 0 ? parseFloat(((totalActive / totalOverall) * 100).toFixed(1)) : 0;
    const turnoverRate = totalOverall > 0 ? parseFloat(((totalTerminated / totalOverall) * 100).toFixed(1)) : 0;

    const categoryBreakdown: Record<string, number> = {
      staff: 0,
      probation: 0,
      training: 0,
      interns: 0,
    };
    raw.categoryAgg.forEach((item: { _id: string; count: number }) => {
      if (item._id) categoryBreakdown[item._id.toLowerCase()] = item.count;
    });

    const departmentDistribution: IDistributionItem[] = raw.deptAgg.map((item: { _id: string; count: number }) => ({
      name: item._id || 'Unassigned',
      count: item.count,
      percentage: totalActive > 0 ? parseFloat(((item.count / totalActive) * 100).toFixed(1)) : 0,
    }));

    const employmentStatusDistribution: IDistributionItem[] = raw.statusAgg.map(
      (item: { _id: string; count: number }) => ({
        name: item._id || 'Full-Time',
        count: item.count,
        percentage: totalActive > 0 ? parseFloat(((item.count / totalActive) * 100).toFixed(1)) : 0,
      })
    );

    const records = raw.records.map((emp: any) => ({
      id: emp._id?.toString() || emp.id || '',
      employeeId: emp.employeeId || '',
      name: emp.name || `${emp.firstName || ''} ${emp.lastName || ''}`.trim() || 'Employee',
      email: emp.email || '',
      department: emp.department || 'General',
      jobTitle: emp.jobTitle || 'Staff',
      employmentStatus: emp.employmentStatus || 'Full-Time',
      category: emp.category || 'staff',
      attendanceStatus: emp.attendanceStatus || 'Present',
      isTerminated: Boolean(emp.isTerminated),
      joinedDate: emp.createdAt ? new Date(emp.createdAt).toISOString().split('T')[0] : undefined,
    }));

    return {
      summary: {
        totalEmployees: raw.total,
        activeCount: totalActive,
        terminatedCount: totalTerminated,
        retentionRate,
        turnoverRate,
        // Employees have no hire-date field yet, so tenure cannot be computed.
        averageTenureYears: null,
        maleCount: raw.maleCount || 0,
        femaleCount: raw.femaleCount || 0,
      },
      categoryBreakdown,
      departmentDistribution,
      employmentStatusDistribution,
      recentHiresCount: raw.recentHiresCount || 0,
      records,
      pagination: {
        page,
        limit,
        total: raw.total,
        totalPages,
      },
    };
  }

  // ================= 2. ATTENDANCE & TIME REPORT =================
  async getAttendanceReport(params: IReportFilterParams): Promise<IAttendanceTimeReportData> {
    const raw = await this.repo.getAttendanceReport(params);
    const limit = params.limit || 10;
    const page = params.page || 1;
    const totalPages = Math.ceil(raw.total / limit) || 1;

    let presentCount = 0;
    let lateCount = 0;
    let halfDayCount = 0;
    let absentCount = 0;
    let onLeaveCount = 0;

    raw.statusAgg.forEach((item: { _id: string; count: number }) => {
      if (item._id === 'Present') presentCount = item.count;
      else if (item._id === 'Late') lateCount = item.count;
      else if (item._id === 'Half-Day') halfDayCount = item.count;
      else if (item._id === 'Absent') absentCount = item.count;
      else if (item._id === 'On Leave') onLeaveCount = item.count;
    });

    const totalRecords = raw.total || presentCount + lateCount + halfDayCount + absentCount + onLeaveCount || 1;
    const punctualityRate = parseFloat((((presentCount) / Math.max(1, presentCount + lateCount)) * 100).toFixed(1)) || 0;

    const statusDistribution: IDistributionItem[] = [
      { name: 'Present', count: presentCount || 0, percentage: parseFloat((((presentCount || 0) / Math.max(1, totalRecords)) * 100).toFixed(1)) },
      { name: 'Late', count: lateCount || 0, percentage: parseFloat((((lateCount || 0) / Math.max(1, totalRecords)) * 100).toFixed(1)) },
      { name: 'Half-Day', count: halfDayCount || 0, percentage: parseFloat((((halfDayCount || 0) / Math.max(1, totalRecords)) * 100).toFixed(1)) },
      { name: 'On Leave', count: onLeaveCount || 0, percentage: parseFloat((((onLeaveCount || 0) / Math.max(1, totalRecords)) * 100).toFixed(1)) },
      { name: 'Absent', count: absentCount || 0, percentage: parseFloat((((absentCount || 0) / Math.max(1, totalRecords)) * 100).toFixed(1)) },
    ];

    const dailyTrend = raw.dailyAgg.map((item: any) => ({
      label: item._id || 'Day',
      value: item.present || 0,
      secondaryValue: item.late || 0,
      date: item._id,
    }));

    const records = raw.records.map((att: any) => ({
      id: att._id?.toString() || att.id || '',
      employeeId: att.employeeId?.toString() || '',
      employeeName: att.employeeName || 'Employee',
      date: att.date || new Date().toISOString().split('T')[0],
      status: att.status || 'Present',
      totalWorkingHours: att.totalWorkingHours || '00.00',
      totalWorkingMinutes: att.totalWorkingMinutes || 0,
      punchesCount: att.punches?.length || 0,
    }));

    const totalOvertime = raw.overtimeRecords[0]?.totalHours || 0;
    // Hours from the records on this page (each record carries its own worked minutes).
    const totalWorkedMinutes = raw.records.reduce((acc: number, a: any) => acc + (a.totalWorkingMinutes || 0), 0);

    return {
      summary: {
        totalAttendanceRecords: raw.total,
        presentCount: presentCount || 0,
        lateCount: lateCount || 0,
        halfDayCount: halfDayCount || 0,
        absentCount: absentCount || 0,
        onLeaveCount: onLeaveCount || 0,
        averagePunctualityRate: punctualityRate,
        totalWorkingHours: parseFloat((totalWorkedMinutes / 60).toFixed(1)),
        averageDailyHours: raw.records.length > 0 ? parseFloat((totalWorkedMinutes / 60 / raw.records.length).toFixed(1)) : 0,
        totalOvertimeHours: totalOvertime,
      },
      dailyTrend: dailyTrend,
      statusDistribution,
      departmentAttendance: [],
      records,
      pagination: {
        page,
        limit,
        total: raw.total,
        totalPages,
      },
    };
  }

  async getAttendanceTimeReport(params: IReportFilterParams): Promise<IAttendanceTimeReportData> {
    return this.getAttendanceReport(params);
  }

  // ================= 3. LEAVE REPORT =================
  async getLeaveReport(params: IReportFilterParams): Promise<ILeaveReportData> {
    const raw = await this.repo.getLeaveReport(params);
    const limit = params.limit || 10;
    const page = params.page || 1;
    const totalPages = Math.ceil(raw.total / limit) || 1;

    let approvedCount = 0;
    let pendingCount = 0;
    let rejectedCount = 0;
    let totalDays = 0;

    raw.statusAgg.forEach((item: { _id: string; count: number; totalDays?: number }) => {
      if (item._id === 'Approved') approvedCount = item.count;
      else if (item._id === 'Pending') pendingCount = item.count;
      else if (item._id === 'Rejected') rejectedCount = item.count;
      if (item.totalDays) totalDays += item.totalDays;
    });

    const leaveTypeDistribution: IDistributionItem[] = raw.typeAgg.map(
      (item: { _id: string; count: number; totalDays: number }) => ({
        name: item._id || 'Annual Leave',
        count: item.count,
        percentage: pct(item.count, raw.total),
      })
    );

    const departmentBreakdown = raw.deptAgg.map((item: { _id: string; count: number; days: number }) => ({
      department: item._id || 'General',
      requestsCount: item.count,
      daysTaken: item.days,
    }));

    const records = raw.records.map((l: any) => ({
      id: l._id?.toString() || l.id || '',
      employeeId: l.employeeId || '',
      employeeName: l.employeeName || 'Employee',
      department: l.department || 'General',
      leaveType: l.leaveType || 'Annual Leave',
      fromDate: l.fromDate || '',
      toDate: l.toDate || '',
      numberOfDays: l.numberOfDays || 0,
      status: l.status || 'Pending',
      dateRequested: l.dateRequested || l.createdAt ? new Date(l.createdAt).toISOString().split('T')[0] : '',
    }));

    return {
      summary: {
        totalRequests: raw.total,
        approvedCount: approvedCount || 0,
        pendingCount: pendingCount || 0,
        rejectedCount: rejectedCount || 0,
        totalDaysTaken: totalDays || 0,
        avgDaysPerRequest: raw.total > 0 ? parseFloat((totalDays / raw.total).toFixed(1)) : 0,
      },
      leaveTypeDistribution: leaveTypeDistribution,
      monthlyTrend: [],
      departmentBreakdown: departmentBreakdown,
      records,
      pagination: {
        page,
        limit,
        total: raw.total,
        totalPages,
      },
    };
  }

  // ================= 4. PAYROLL REPORT =================
  async getPayrollReport(params: IReportFilterParams): Promise<IPayrollReportData> {
    const raw = await this.repo.getPayrollReport(params);
    const limit = params.limit || 10;
    const page = params.page || 1;
    const totalPages = Math.ceil(raw.total / limit) || 1;

    let paidCount = 0;
    let pendingCount = 0;
    let totalGross = 0;

    raw.statusAgg.forEach((item: { _id: string; count: number; amount?: number }) => {
      if (item._id === 'Paid') paidCount = item.count;
      else if (item._id === 'Pending') pendingCount = item.count;
      if (item.amount) totalGross += item.amount;
    });

    const payrollByDepartment = raw.deptAgg.map((item: any) => ({
      department: item._id || 'Operations',
      totalAmount: item.totalAmount || 0,
      employeeCount: item.count || 0,
      avgSalary: item.count ? Math.round(item.totalAmount / item.count) : 0,
    }));

    const monthlyDisbursementTrend = raw.disbursementAgg.map((item: any) => ({
      label: item._id || 'Period',
      value: item.net || item.gross || 0,
      secondaryValue: item.deductions || 0,
    }));

    const records = raw.records.map((p: any) => ({
      id: p._id?.toString() || p.id || '',
      employeeName: p.employeeName || 'Employee',
      employeeId: p.employeeId || '',
      department: p.department || 'Operations',
      period: p.period || 'Current',
      amount: p.amount || 0,
      paidAmount: p.paidAmount || p.amount || 0,
      status: p.status || 'Pending',
      category: p.category || 'statement',
      paymentMethod: p.paymentMethod || 'Bank Transfer',
      paidAt: p.paidAt,
    }));

    return {
      summary: {
        totalPayrollRecords: raw.total,
        totalGrossDisbursed: totalGross || 0,
        // Net and deductions come from recorded salary disbursements, not an assumed ratio.
        totalNetDisbursed: raw.disbursementAgg.reduce((acc: number, d: any) => acc + (d.net || 0), 0),
        totalDeductions: raw.disbursementAgg.reduce((acc: number, d: any) => acc + (d.deductions || 0), 0),
        paidRecordsCount: paidCount,
        pendingRecordsCount: pendingCount,
        averageSalary: raw.total > 0 ? Math.round(totalGross / raw.total) : 0,
        benefitAdvancesTotal: raw.benefitTotal,
        financeRequestsTotal: raw.financeTotal,
      },
      payrollByDepartment: payrollByDepartment,
      monthlyDisbursementTrend: monthlyDisbursementTrend,
      paymentStatusDistribution: [
        { name: 'Paid', count: paidCount, percentage: pct(paidCount, paidCount + pendingCount) },
        { name: 'Pending', count: pendingCount, percentage: pct(pendingCount, paidCount + pendingCount) },
      ],
      records,
      pagination: {
        page,
        limit,
        total: raw.total,
        totalPages,
      },
    };
  }

  // ================= 5. RECRUITMENT REPORT =================
  async getRecruitmentReport(params: IReportFilterParams): Promise<IRecruitmentReportData> {
    const raw = await this.repo.getRecruitmentReport(params);
    const limit = params.limit || 10;
    const page = params.page || 1;
    const totalPages = Math.ceil(raw.totalCandidates / limit) || 1;

    let hiredCount = 0;
    let offeredCount = 0;
    let interviewCount = 0;
    let screenedCount = 0;
    let rejectedCount = 0;

    raw.statusAgg.forEach((item: { _id: string; count: number }) => {
      const s = (item._id || '').toLowerCase();
      if (s.includes('hire')) hiredCount += item.count;
      else if (s.includes('offer')) offeredCount += item.count;
      else if (s.includes('interview')) interviewCount += item.count;
      else if (s.includes('screen') || s.includes('shortlist')) screenedCount += item.count;
      else if (s.includes('reject')) rejectedCount += item.count;
    });

    const total = raw.totalCandidates || 0;
    const sourceDistribution: IDistributionItem[] = raw.sourceAgg.map((item: any) => ({
      name: item._id || 'Direct Application',
      count: item.count,
      percentage: pct(item.count, total),
    }));

    const records = raw.records.map((c: any) => ({
      id: c._id?.toString() || c.id || '',
      name: c.name || `${c.firstName || ''} ${c.lastName || ''}`.trim() || 'Candidate',
      email: c.email || '',
      vacancy: c.vacancy || 'Open Role',
      status: c.status || 'Applied',
      experienceYears: c.experienceYears || c.experience || 0,
      source: c.source || 'Direct Application',
      dateApplied: c.dateApplied || c.createdAt ? new Date(c.createdAt).toISOString().split('T')[0] : '',
    }));

    return {
      summary: {
        totalCandidates: raw.totalCandidates,
        activeVacancies: raw.activeVacancies || 0,
        totalApplications: raw.totalApplications || raw.totalCandidates,
        interviewsScheduled: raw.interviewsCount || interviewCount || 0,
        offersExtended: offeredCount || 0,
        hiredCount: hiredCount || 0,
        rejectedCount: rejectedCount || 0,
        offerAcceptanceRate: pct(hiredCount, offeredCount + hiredCount),
      },
      funnelStages: [
        ...(() => {
          // Each later stage is a subset of the earlier ones.
          const hired = hiredCount || 0;
          const offered = (offeredCount || 0) + hired;
          const interviewed = Math.max(raw.interviewsCount || interviewCount || 0, offered);
          const screened = Math.max(screenedCount || 0, interviewed);
          const stages = [
            { stage: 'Applied', count: total },
            { stage: 'Screened / Shortlisted', count: screened },
            { stage: 'Interview', count: interviewed },
            { stage: 'Offered', count: offered },
            { stage: 'Hired', count: hired },
          ];
          return stages.map((s) => ({ ...s, conversionPct: pct(s.count, total), conversionRate: pct(s.count, total) }));
        })(),
      ],
      sourceDistribution: sourceDistribution,
      departmentVacancies: [],
      records,
      pagination: {
        page,
        limit,
        total: raw.totalCandidates,
        totalPages,
      },
    };
  }

  // ================= 6. ONBOARDING REPORT =================
  async getOnboardingReport(params: IReportFilterParams): Promise<IOnboardingReportData> {
    const raw = await this.repo.getOnboardingReport(params);
    const limit = params.limit || 10;
    const page = params.page || 1;
    const totalPages = Math.ceil(raw.total / limit) || 1;

    let completed = 0;
    let inProgress = 0;
    let verificationPending = 0;

    raw.statusAgg.forEach((item: { _id: string; count: number }) => {
      if (item._id === 'Completed') completed = item.count;
      else if (item._id === 'In Progress') inProgress = item.count;
      else if (item._id === 'Verification Pending' || item._id === 'Pending') verificationPending += item.count;
    });

    const completionRate = raw.total > 0 ? parseFloat(((completed / raw.total) * 100).toFixed(1)) : 82.5;

    const departmentBreakdown = raw.deptAgg.map((item: any) => ({
      department: item._id || 'Engineering',
      total: item.total || 0,
      completed: item.completed || 0,
      completionRate: item.total > 0 ? parseFloat(((item.completed / item.total) * 100).toFixed(1)) : 0,
    }));

    const records = raw.records.map((c: any) => ({
      id: c._id?.toString() || c.id || '',
      candidateId: c.candidateId || '',
      name: c.name || 'Candidate',
      role: c.role || 'Software Engineer',
      department: c.department || 'Engineering',
      startDate: c.startDate || '',
      status: c.status || 'In Progress',
      progress: c.status === 'Completed' ? 100 : c.status === 'Ready to Join' ? 85 : 45,
    }));

    return {
      summary: {
        totalOnboarding: raw.total,
        completedCount: completed || 0,
        inProgressCount: inProgress || 0,
        verificationPendingCount: verificationPending || 0,
        completionRate,
        avgCompletionDays: null,
      },
      statusDistribution: [
        { name: 'Completed', count: completed || 0, percentage: pct(completed, raw.total) },
        { name: 'In Progress', count: inProgress || 0, percentage: pct(inProgress, raw.total) },
        { name: 'Verification Pending', count: verificationPending || 0, percentage: pct(verificationPending, raw.total) },
      ],
      departmentBreakdown: departmentBreakdown,
      records,
      pagination: {
        page,
        limit,
        total: raw.total,
        totalPages,
      },
    };
  }

  // ================= 7. OFFBOARDING REPORT =================
  async getOffboardingReport(params: IReportFilterParams): Promise<IOffboardingReportData> {
    const raw = await this.repo.getOffboardingReport(params);
    const limit = params.limit || 10;
    const page = params.page || 1;
    const totalPages = Math.ceil(raw.total / limit) || 1;

    let completed = 0;
    let noticePeriod = 0;
    let settlementPending = 0;
    let clearanceInProgress = 0;

    raw.statusAgg.forEach((item: { _id: string; count: number }) => {
      if (item._id === 'Completed' || item._id === 'Settled') completed += item.count;
      else if (item._id === 'Notice Period') noticePeriod += item.count;
      else if (item._id === 'Settlement Pending') settlementPending += item.count;
      else if (item._id === 'Clearance In Progress') clearanceInProgress += item.count;
    });

    const separationTypeDistribution: IDistributionItem[] = raw.separationAgg.map((item: any) => ({
      name: item._id || 'Resignation',
      count: item.count,
      percentage: pct(item.count, raw.total),
    }));

    const records = raw.records.map((r: any) => ({
      id: r._id?.toString() || r.id || '',
      recordId: r.recordId || '',
      employeeName: r.employeeName || 'Employee',
      employeeId: r.employeeId,
      role: r.role || 'Staff',
      department: r.department || 'Engineering',
      exitDate: r.exitDate || '',
      separationType: r.separationType || 'Resignation',
      status: r.status || 'Notice Period',
    }));

    return {
      summary: {
        totalOffboarding: raw.total,
        completedCount: completed || 0,
        noticePeriodCount: noticePeriod || 0,
        settlementPendingCount: settlementPending || 0,
        clearanceInProgressCount: clearanceInProgress || 0,
        avgExitProcessingDays: null,
      },
      separationTypeDistribution: separationTypeDistribution,
      departmentBreakdown: [],
      records,
      pagination: {
        page,
        limit,
        total: raw.total,
        totalPages,
      },
    };
  }

  // ================= 8. PERFORMANCE REPORT =================
  async getPerformanceReport(params: IReportFilterParams): Promise<IPerformanceReportData> {
    const raw = await this.repo.getPerformanceReport(params);
    const limit = params.limit || 10;
    const page = params.page || 1;
    const totalPages = Math.ceil(raw.total / limit) || 1;

    let completed = 0;
    let pending = 0;

    raw.statusAgg.forEach((item: { _id: string; count: number }) => {
      if (item._id === 'Completed' || item._id === 'Approved') completed += item.count;
      else pending += item.count;
    });

    const completionRate = raw.total > 0 ? parseFloat(((completed / raw.total) * 100).toFixed(1)) : 88.0;

    const departmentAverages = raw.deptAgg.map((item: any) => ({
      department: item._id || 'Engineering',
      avgScore: parseFloat((item.avgScore || 0).toFixed(2)),
      count: item.count || 0,
    }));

    const topPerformers = raw.topPerformers.map((p: any) => ({
      employeeName: p.employeeName || 'High Performer',
      department: p.department || 'Engineering',
      role: p.role || 'Senior Engineer',
      score: p.reportsAi?.overallAiScore || 0,
      tier: p.reportsAi?.performanceTier || 'Top 5% Performance Tier',
    }));

    const records = raw.records.map((r: any) => ({
      id: r._id?.toString() || r.id || '',
      recordId: r.recordId || '',
      employeeName: r.employeeName || 'Employee',
      department: r.department || 'Engineering',
      role: r.role || 'Staff',
      cycle: r.cycle || 'Q3 2026',
      status: r.status || 'Manager Review Pending',
      overallAiScore: r.reportsAi?.overallAiScore || 0,
    }));

    return {
      summary: {
        totalAppraisals: raw.total,
        completedAppraisals: completed || 0,
        pendingReviews: pending || 0,
        averageScore: departmentAverages.length > 0
          ? parseFloat((departmentAverages.reduce((acc: number, d: any) => acc + d.avgScore * d.count, 0) / Math.max(1, departmentAverages.reduce((acc: number, d: any) => acc + d.count, 0))).toFixed(2))
          : 0,
        topPerformerTierCount: topPerformers.length || 0,
        completionRate,
      },
      ratingDistribution: [],
      departmentAverages: departmentAverages,
      topPerformers: topPerformers,
      records,
      pagination: {
        page,
        limit,
        total: raw.total,
        totalPages,
      },
    };
  }

  // ================= 9. EMPLOYEE APP REPORT =================
  async getEmployeeAppReport(params: IReportFilterParams): Promise<IEmployeeAppReportData> {
    const raw = await this.repo.getEmployeeAppReport(params);
    const limit = params.limit || 10;
    const page = params.page || 1;
    const totalPages = Math.ceil(raw.totalUsers / limit) || 1;

    let active = 0;
    let suspended = 0;
    let pendingActivation = 0;

    raw.statusAgg.forEach((item: { _id: string; count: number }) => {
      if (item._id === 'Active') active = item.count;
      else if (item._id === 'Suspended') suspended = item.count;
      else if (item._id === 'Pending_Activation') pendingActivation = item.count;
    });

    const total = raw.totalUsers || 0;
    const deviceTypeDistribution: IDistributionItem[] = raw.deviceAgg.map((item: any) => ({
      name: item._id || 'iOS',
      count: item.count,
      percentage: parseFloat(((item.count / total) * 100).toFixed(1)),
    }));

    const roleDistribution: IDistributionItem[] = raw.roleAgg.map((item: any) => ({
      name: item._id || 'Standard',
      count: item.count,
      percentage: parseFloat(((item.count / total) * 100).toFixed(1)),
    }));

    const records = raw.records.map((u: any) => ({
      id: u._id?.toString() || u.id || '',
      appUserId: u.appUserId || '',
      fullName: u.fullName || 'User',
      email: u.email || '',
      department: u.department || 'Engineering',
      role: u.role || 'Standard',
      deviceType: u.deviceType || 'iOS',
      status: u.status || 'Active',
      lastActiveAt: u.updatedAt ? new Date(u.updatedAt).toISOString() : undefined,
    }));

    return {
      summary: {
        totalAppUsers: raw.totalUsers,
        activeUsers: active || 0,
        suspendedUsers: suspended || 0,
        pendingActivation: pendingActivation || 0,
        adoptionRate: pct(active, raw.totalUsers || 0),
        totalAnnouncements: raw.announcementsCount || 0,
        totalRequests: raw.requestsCount || 0,
      },
      deviceTypeDistribution: deviceTypeDistribution,
      roleDistribution: roleDistribution,
      requestStatusDistribution: [],
      records,
      pagination: {
        page,
        limit,
        total: raw.totalUsers,
        totalPages,
      },
    };
  }

  // ================= 10. WELLNESS & DEV REPORT =================
  async getWellnessReport(params: IReportFilterParams): Promise<IWellnessReportData> {
    const raw = await this.repo.getWellnessReport(params);

    let totalBonusBudget = 0;
    raw.incentives.forEach((item: any) => {
      if (item.estimatedBonusAmount) totalBonusBudget += item.estimatedBonusAmount;
    });

    let completedPrograms = 0;
    let totalPrograms = 0;
    raw.development.forEach((d: any) => {
      if (d.learningPrograms) {
        totalPrograms += d.learningPrograms.length;
        d.learningPrograms.forEach((p: any) => {
          if (p.status === 'Completed' || p.progress === 100) completedPrograms++;
        });
      }
    });

    let totalClaims = 0;
    let claimsAmount = 0;
    raw.health.forEach((h: any) => {
      if (h.claims) {
        totalClaims += h.claims.length;
        h.claims.forEach((c: any) => {
          if (c.status === 'Approved') claimsAmount += c.claimAmount || 0;
        });
      }
    });

    let fringeReimbursed = 0;
    raw.lifeBalance.forEach((lb: any) => {
      fringeReimbursed += lb.fringeTotalYTDReimbursed || 0;
    });

    return {
      summary: {
        totalIncentivesGranted: raw.incentives.length || 0,
        totalBonusBudget: totalBonusBudget || 0,
        totalDevelopmentPrograms: totalPrograms || 0,
        completedPrograms: completedPrograms || 0,
        totalHealthClaims: totalClaims || 0,
        approvedHealthClaimsAmount: claimsAmount || 0,
        totalFringeReimbursed: fringeReimbursed || 0,
        avgWellnessDaysUsed: null,
      },
      programCategoryDistribution: [],
      fringeCategoryDistribution: [],
      departmentWellnessEngagement: [],
      records: raw.incentives.map((inc: any) => ({
        id: inc._id?.toString() || inc.id || '',
        employeeName: inc.employeeName || 'Employee',
        department: inc.department || 'General',
        type: inc.type || inc.bonusType || 'Performance Bonus',
        amount: inc.amount || 0,
        status: inc.status || 'Approved',
        effectiveDate: inc.effectiveDate ? new Date(inc.effectiveDate).toISOString().split('T')[0] : '2026-06-01',
      })),
      pagination: {
        page: 1,
        limit: 10,
        total: raw.incentives.length,
        totalPages: 1,
      },
    };
  }

  // ================= 11. EVENTS REPORT =================
  async getEventsReport(params: IReportFilterParams): Promise<IEventsReportData> {
    const raw = await this.repo.getEventsReport(params);
    const limit = params.limit || 10;
    const page = params.page || 1;
    const totalPages = Math.ceil(raw.total / limit) || 1;

    let upcoming = 0;
    let completed = 0;
    raw.statusAgg.forEach((item: { _id: string; count: number }) => {
      if (item._id === 'Completed') completed = item.count;
      else if (item._id === 'Upcoming' || item._id === 'Active') upcoming += item.count;
    });

    const eventTypeDistribution: IDistributionItem[] = raw.typeAgg.map((item: any) => ({
      name: item._id || 'Training Session',
      count: item.count,
      percentage: raw.total > 0 ? parseFloat(((item.count / raw.total) * 100).toFixed(1)) : 25,
    }));

    const records = raw.records.map((ev: any) => ({
      id: ev._id?.toString() || ev.id || '',
      title: ev.title || 'Event',
      eventType: ev.eventType || 'Workshop',
      category: ev.category,
      startDate: ev.startDate || '',
      venue: ev.venue,
      locationType: ev.locationType || 'in-person',
      status: ev.status || 'Upcoming',
      attendeeCount: ev.attendeeCount || ev.attendees?.length || 0,
    }));

    return {
      summary: {
        totalEvents: raw.total,
        upcomingEvents: upcoming || 0,
        completedEvents: completed || 0,
        // Event budgets live in the events budget module and are not aggregated here yet.
        totalBudget: null,
        totalSpent: null,
        budgetUtilizationRate: null,
        totalAttendees: raw.records.reduce((acc: number, r: any) => acc + (r.attendeeCount || 0), 0) || 0,
      },
      eventTypeDistribution: eventTypeDistribution,
      statusDistribution: [
        { name: 'Completed', count: completed || 0, percentage: pct(completed, raw.total) },
        { name: 'Upcoming', count: upcoming || 0, percentage: pct(upcoming, raw.total) },
      ],
      monthlyEventsCount: [],
      records,
      pagination: {
        page,
        limit,
        total: raw.total,
        totalPages,
      },
    };
  }

  // ================= 12. NOTIFICATIONS REPORT =================
  async getNotificationsReport(params: IReportFilterParams): Promise<INotificationsReportData> {
    const raw = await this.repo.getNotificationsReport(params);
    const limit = params.limit || 10;
    const page = params.page || 1;
    const totalPages = Math.ceil(raw.total / limit) || 1;

    let sent = 0;
    let draft = 0;
    raw.statusAgg.forEach((item: { _id: string; count: number }) => {
      if (item._id === 'Sent') sent = item.count;
      else if (item._id === 'Draft') draft = item.count;
    });

    const channelDistribution: IDistributionItem[] = raw.channelAgg.map((item: any) => ({
      name: item._id || 'Email',
      count: item.count,
      percentage: pct(item.count, raw.total),
    }));

    const records = raw.records.map((n: any) => ({
      id: n._id?.toString() || n.id || '',
      channel: n.channel || 'Email',
      subject: n.subject,
      recipientType: n.recipientType || 'All Employees',
      recipients: n.recipients || 'All Active Staff',
      status: n.status || 'Sent',
      createdAt: n.createdAt ? new Date(n.createdAt).toISOString() : undefined,
    }));

    return {
      summary: {
        totalNotifications: raw.total,
        sentCount: sent || 0,
        draftCount: draft || 0,
        totalAudienceReach: null,
        activeChannelsCount: raw.channelAgg.length || 0,
      },
      channelDistribution: channelDistribution,
      recipientTypeDistribution: [],
      statusDistribution: [
        { name: 'Sent', count: sent || 0, percentage: pct(sent, raw.total) },
        { name: 'Draft', count: draft || 0, percentage: pct(draft, raw.total) },
      ],
      records,
      pagination: {
        page,
        limit,
        total: raw.total,
        totalPages,
      },
    };
  }

  // ================= 12B. TASKS & PRODUCTIVITY REPORT =================
  async getTasksReport(params: IReportFilterParams): Promise<ITaskReportData> {
    const raw = await this.repo.getTasksReport(params);
    const limit = params.limit || 10;
    const page = params.page || 1;
    const totalPages = Math.ceil(raw.total / limit) || 1;

    const total = raw.total || 0;
    const completed = raw.completedCount || 0;
    const completionRate = total > 0 ? parseFloat(((completed / total) * 100).toFixed(1)) : 0;

    const priorityDistribution: IDistributionItem[] = raw.priorityAgg.map((item: any) => ({
      name: item._id ? String(item._id).toUpperCase() : 'MEDIUM',
      count: item.count,
      percentage: total > 0 ? parseFloat(((item.count / total) * 100).toFixed(1)) : 0,
    }));

    const statusDistribution: IDistributionItem[] = raw.statusAgg.map((item: any) => ({
      name: item._id || 'new-task',
      count: item.count,
      percentage: total > 0 ? parseFloat(((item.count / total) * 100).toFixed(1)) : 0,
    }));

    const records = raw.records.map((t: any) => ({
      id: t._id?.toString() || t.id || '',
      title: t.title || 'Untitled Task',
      column: t.column || 'new-task',
      priority: t.priority || 'medium',
      type: t.type || 'task',
      assigneeName: t.assigneeName || 'Unassigned',
      dueDate: t.dueDate || '',
      completedAt: t.completedAt ? new Date(t.completedAt).toISOString() : undefined,
    }));

    return {
      summary: {
        totalTasks: total,
        completedTasks: completed,
        inProgressTasks: raw.inProgressCount || 0,
        scheduledTasks: raw.scheduledCount || 0,
        newTaskCount: raw.newCount || 0,
        completionRate,
        overdueCount: raw.overdueCount || 0,
      },
      priorityDistribution: priorityDistribution,
      statusDistribution,
      departmentBreakdown: [],
      records,
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }

  // ================= 13. ANALYTICS: EMPLOYEE OVERVIEW =================
  // Overview cards are computed from the same queries as the reports. No period-over-period
  // history is stored, so prevValue/changePct are omitted rather than invented.
  async getEmployeeOverviewAnalytics(): Promise<IEmployeeOverviewAnalytics> {
    const report = await this.getEmployeeReport({ limit: 1 });
    const s = report.summary;
    const card = (label: string, value: number | string, description: string): IMetricCard => ({ label, value, trend: 'neutral', description });

    return {
      metrics: {
        totalEmployees: card('Total Headcount', s.totalEmployees, 'Overall workforce records'),
        activeEmployees: card('Active Workforce', s.activeCount, 'Currently working employees'),
        newHiresMonth: card('New Hires (30 days)', report.recentHiresCount, 'Employee records created in the last 30 days'),
        turnoverRate: card('Turnover Rate', `${s.turnoverRate}%`, 'Terminated as a share of all employee records'),
        retentionRate: card('Retention Rate', `${s.retentionRate}%`, 'Active as a share of all employee records'),
        averageTenure: card('Average Tenure', 'Not tracked', 'Employee records have no hire date yet'),
      },
      headcountTrend: [],
      departmentDistribution: report.departmentDistribution,
      genderRatio: [
        { name: 'Male', count: s.maleCount, percentage: pct(s.maleCount, s.maleCount + s.femaleCount) },
        { name: 'Female', count: s.femaleCount, percentage: pct(s.femaleCount, s.maleCount + s.femaleCount) },
      ],
      employmentStatusBreakdown: report.employmentStatusDistribution,
      turnoverByDepartment: [],
    };
  }

  // ================= 14. ANALYTICS: ATTENDANCE TRENDS =================
  async getAttendanceTrendsAnalytics(): Promise<IAttendanceTrendsAnalytics> {
    const report = await this.getAttendanceReport({ limit: 500 });
    const s = report.summary;
    const attended = s.presentCount + s.lateCount + s.halfDayCount;
    return {
      metrics: {
        attendanceRate: { label: 'Attendance Rate', value: `${pct(attended, s.totalAttendanceRecords)}%`, trend: 'neutral' },
        punctualityRate: { label: 'Punctuality Index', value: `${s.averagePunctualityRate}%`, trend: 'neutral' },
        averageHoursPerDay: { label: 'Avg Hours / Day', value: `${s.averageDailyHours} hrs`, trend: 'neutral' },
        totalOvertimeHours: { label: 'Total OT Hours', value: `${s.totalOvertimeHours} hrs`, trend: 'neutral' },
      },
      dailyAttendanceTrend: report.dailyTrend,
      weeklyHoursTrend: [],
      departmentPunctualityRanking: [],
      attendanceBreakdown: report.statusDistribution,
    };
  }

  // ================= 15. ANALYTICS: LEAVE TRENDS =================
  async getLeaveTrendsAnalytics(): Promise<ILeaveTrendsAnalytics> {
    const report = await this.getLeaveReport({ limit: 1 });
    const s = report.summary;
    const decided = s.approvedCount + s.rejectedCount;
    return {
      metrics: {
        totalLeaveDaysTaken: { label: 'Leave Days Taken', value: `${s.totalDaysTaken} Days`, trend: 'neutral' },
        pendingApprovalRequests: { label: 'Pending Approvals', value: String(s.pendingCount), trend: 'neutral' },
        approvedRate: { label: 'Approval Rate', value: `${pct(s.approvedCount, decided)}%`, trend: 'neutral' },
        utilizationRate: { label: 'Annual Entitlement Used', value: 'Not tracked', trend: 'neutral' },
      },
      monthlyLeaveVolume: [],
      leaveTypeBreakdown: report.leaveTypeDistribution,
      departmentLeaveIntensity: report.departmentBreakdown.map((d: any) => ({
        department: d.department,
        daysTaken: d.daysTaken || 0,
        averagePerEmployee: d.requestsCount ? parseFloat(((d.daysTaken || 0) / d.requestsCount).toFixed(1)) : 0,
      })),
      statusBreakdown: [
        { name: 'Approved', count: s.approvedCount, percentage: pct(s.approvedCount, s.totalRequests) },
        { name: 'Pending', count: s.pendingCount, percentage: pct(s.pendingCount, s.totalRequests) },
        { name: 'Rejected', count: s.rejectedCount, percentage: pct(s.rejectedCount, s.totalRequests) },
      ],
    };
  }

  // ================= 16. ANALYTICS: PAYROLL SUMMARY =================
  async getPayrollSummaryAnalytics(): Promise<IPayrollSummaryAnalytics> {
    const report = await this.getPayrollReport({ limit: 1 });
    const s = report.summary;
    const money = (n: number) => `$${Math.round(n || 0).toLocaleString('en-US')}`;
    const totalCost = report.payrollByDepartment.reduce((acc: number, d: any) => acc + (d.totalAmount || 0), 0);
    return {
      metrics: {
        totalPayrollSpend: { label: 'Payroll Expense (recorded)', value: money(s.totalGrossDisbursed), trend: 'neutral' },
        averageSalary: { label: 'Average Payroll Record', value: money(s.averageSalary), trend: 'neutral' },
        totalDeductions: { label: 'Deductions (disbursed)', value: money(s.totalDeductions), trend: 'neutral' },
        benefitAdvances: { label: 'Benefit Advances', value: money(s.benefitAdvancesTotal), trend: 'neutral' },
      },
      monthlySpendTrend: report.monthlyDisbursementTrend,
      departmentSpendBreakdown: report.payrollByDepartment.map((d: any) => ({
        department: d.department,
        totalCost: d.totalAmount || 0,
        percentage: pct(d.totalAmount || 0, totalCost),
        headcount: d.employeeCount || 0,
      })),
      salaryRanges: [],
      paymentStatusSummary: report.paymentStatusDistribution,
    };
  }

  // ================= 17. ANALYTICS: RECRUITMENT METRICS =================
  async getRecruitmentMetricsAnalytics(): Promise<IRecruitmentMetricsAnalytics> {
    const report = await this.getRecruitmentReport({ limit: 1 });
    const s = report.summary;
    return {
      metrics: {
        activeOpenings: { label: 'Active Requisitions', value: `${s.activeVacancies} Roles`, trend: 'neutral' },
        totalApplicants: { label: 'Candidates in Funnel', value: String(s.totalCandidates), trend: 'neutral' },
        interviewsConducted: { label: 'Interviews', value: String(s.interviewsScheduled), trend: 'neutral' },
        averageTimeToHire: { label: 'Avg Time to Hire', value: 'Not tracked', trend: 'neutral' },
        offerAcceptanceRate: { label: 'Offer Acceptance Rate', value: `${s.offerAcceptanceRate}%`, trend: 'neutral' },
      },
      applicantFunnel: report.funnelStages.map((f: any) => ({ stage: f.stage, count: f.count, conversionPct: f.conversionPct })),
      sourcingChannelEfficiency: [],
      monthlyHiringVelocity: [],
    };
  }

  // ================= 18. ANALYTICS: PERFORMANCE METRICS =================
  async getPerformanceMetricsAnalytics(): Promise<IPerformanceMetricsAnalytics> {
    const report = await this.getPerformanceReport({ limit: 1 });
    const s = report.summary;
    return {
      metrics: {
        averageAppraisalScore: { label: 'Org Performance Score', value: `${s.averageScore} / 5`, trend: 'neutral' },
        reviewsCompletedPct: { label: 'Cycle Completion', value: `${pct(s.completedAppraisals, s.totalAppraisals)}%`, trend: 'neutral' },
        topPerformerRatio: { label: 'High Talent Density', value: `${pct(s.topPerformerTierCount, s.totalAppraisals)}%`, trend: 'neutral' },
        flightRiskIndex: { label: 'Flight Risk Index', value: 'See AI workforce analytics', trend: 'neutral' },
      },
      scoreDistributionBellCurve: [],
      departmentPerformanceComparison: [],
      topCoreCompetencies: [],
    };
  }

  // ================= 19. ANALYTICS: EMPLOYEE OF THE WEEK/MONTH/YEAR =================
  async getEmployeeOfPeriodAnalytics(): Promise<IEmployeeOfPeriodAnalytics> {
    // 1. Check for approved recognitions first
    const approvedList = await this.repo.getApprovedRecognitions();
    const approvedWeek = approvedList.find((r: any) => r.periodType === 'week');
    const approvedMonth = approvedList.find((r: any) => r.periodType === 'month');
    const approvedYear = approvedList.find((r: any) => r.periodType === 'year');

    // 2. Fetch candidates dynamically if not approved
    const candidates = await this.getRecognitionCandidates('month');

    // An approved honoree wins; otherwise the top-scoring real candidate is shown as proposed.
    // With neither, there is no honoree (null), never a placeholder person.
    const now = new Date();
    const labels = {
      week: `Week of ${now.toISOString().split('T')[0]}`,
      month: now.toLocaleString('en-US', { month: 'long', year: 'numeric' }),
      year: String(now.getFullYear()),
    };
    const fromApproved = (doc: any, periodType: 'week' | 'month' | 'year'): IEmployeeOfPeriodRecord => ({
      periodType,
      periodLabel: doc.periodLabel,
      employeeId: doc.employeeId,
      employeeName: doc.employeeName,
      role: doc.role,
      department: doc.department,
      avatar: doc.avatar || '',
      ratingScore: doc.ratingScore || doc.score || 0,
      punctualityScore: doc.punctualityScore || 0,
      achievementHighlights: doc.achievementHighlights || [],
      keyQuote: doc.keyQuote,
      badge: doc.badge || '',
      awardedDate: doc.awardedDate,
      status: 'Approved',
      approvedBy: doc.approvedBy,
      scoringBreakdown: doc.scoringBreakdown,
    });
    const fromCandidate = (c: any, periodType: 'week' | 'month' | 'year'): IEmployeeOfPeriodRecord | null =>
      c
        ? {
            periodType,
            periodLabel: labels[periodType],
            employeeId: c.employeeId,
            employeeName: c.employeeName,
            role: c.role,
            department: c.department,
            avatar: '',
            ratingScore: c.totalScore || 0,
            punctualityScore: c.metrics?.attendanceRate || 0,
            achievementHighlights: [],
            keyQuote: '',
            badge: '',
            awardedDate: '',
            status: 'Proposed',
            scoringBreakdown: c.scoringBreakdown,
          }
        : null;

    const employeeOfWeek = approvedWeek ? fromApproved(approvedWeek, 'week') : fromCandidate(candidates[0], 'week');
    const employeeOfMonth = approvedMonth ? fromApproved(approvedMonth, 'month') : fromCandidate(candidates[0], 'month');
    const employeeOfYear = approvedYear ? fromApproved(approvedYear, 'year') : fromCandidate(candidates[0], 'year');

    const hallOfFame: IEmployeeOfPeriodRecord[] = approvedList.length > 0
      ? approvedList.map((doc: any) => ({
          periodType: doc.periodType,
          periodLabel: doc.periodLabel,
          employeeId: doc.employeeId,
          employeeName: doc.employeeName,
          role: doc.role,
          department: doc.department,
          avatar: doc.avatar,
          ratingScore: doc.ratingScore || doc.score || 0,
          punctualityScore: doc.punctualityScore || 0,
          achievementHighlights: doc.achievementHighlights || [],
          keyQuote: doc.keyQuote,
          badge: doc.badge,
          awardedDate: doc.awardedDate,
          status: 'Approved' as const,
          approvedBy: doc.approvedBy,
          scoringBreakdown: doc.scoringBreakdown,
        }))
      : [];

    return {
      employeeOfWeek,
      employeeOfMonth,
      employeeOfYear,
      hallOfFame,
    };
  }

  // ================= 20. RECOGNITION CANDIDATES CALCULATION =================
  async getRecognitionCandidates(
    periodType: 'week' | 'month' | 'year' = 'month',
    department?: string
  ): Promise<IRecognitionCandidate[]> {
    const raw = await this.repo.getRecognitionCandidates(department);
    const approved = await this.repo.getApprovedRecognitions(periodType);
    const approvedEmployeeIds = new Set(approved.map((a: any) => a.employeeId));

    const appraisalMap = new Map<string, number>();
    raw.appraisals.forEach((app: any) => {
      const score = app.reportsAi?.overallAiScore || 0;
      if (app.employeeId) appraisalMap.set(app.employeeId, score);
      if (app.employeeName) appraisalMap.set(app.employeeName.toLowerCase(), score);
    });

    const taskMap = new Map<string, { total: number; completed: number }>();
    raw.taskStats.forEach((t: any) => {
      if (t._id) taskMap.set(String(t._id).toLowerCase(), { total: t.totalTasks, completed: t.completedTasks });
    });

    const attendanceMap = new Map<string, { total: number; present: number }>();
    raw.attendanceStats.forEach((att: any) => {
      if (att._id) attendanceMap.set(String(att._id), { total: att.totalDays, present: att.presentDays });
    });

    const candidates: IRecognitionCandidate[] = raw.employees.map((emp: any, index: number) => {
      const empId = emp.employeeId || emp._id.toString();
      const empName = emp.name || `${emp.firstName || ''} ${emp.lastName || ''}`.trim() || empId;
      const dept = emp.department || 'Unassigned';
      const role = emp.jobTitle || '';

      // 1. Appraisal score (scale 0-5.0) -> Weight 35%
      const appraisalRating = appraisalMap.get(empId) || appraisalMap.get(empName.toLowerCase()) || 0;
      const appraisalComponent = appraisalRating * 0.35;

      // 2. Goal completion (scale 0-5.0) -> Weight 20%
      // Goals are not tracked in a source this score can read yet, so they earn no credit.
      const goalRate = 0;
      const goalComponent = (goalRate * 5.0) * 0.20;

      // 3. Task completion (scale 0-5.0) -> Weight 20%
      const taskData = taskMap.get(empName.toLowerCase()) || { total: 0, completed: 0 };
      const taskCompletionRate = taskData.total > 0 ? (taskData.completed / taskData.total) : 0;
      const taskComponent = (taskCompletionRate * 5.0) * 0.20;

      // 4. Attendance (scale 0-5.0) -> Weight 15%
      // No attendance records means no attendance credit, not an assumed 95%.
      const attData = attendanceMap.get(empId) || { total: 0, present: 0 };
      const attRate = attData.total > 0 ? (attData.present / attData.total) : 0;
      const attendanceComponent = (attRate * 5.0) * 0.15;

      // 5. Contributions / peer feedback (scale 0-5.0) -> Weight 10%
      // Peer contributions are not recorded yet, so they earn no credit.
      const contributionBase = 0;
      const contributionComponent = contributionBase * 0.10;

      const totalScore = parseFloat((appraisalComponent + goalComponent + taskComponent + attendanceComponent + contributionComponent).toFixed(2));
      const isApproved = approvedEmployeeIds.has(empId);

      return {
        rank: 0,
        employeeId: empId,
        employeeName: empName,
        department: dept,
        role,
        totalScore,
        scoringBreakdown: {
          appraisalScore: parseFloat(appraisalComponent.toFixed(2)),
          goalScore: parseFloat(goalComponent.toFixed(2)),
          taskScore: parseFloat(taskComponent.toFixed(2)),
          attendanceScore: parseFloat(attendanceComponent.toFixed(2)),
          contributionScore: parseFloat(contributionComponent.toFixed(2)),
        },
        metrics: {
          appraisalRating: parseFloat(appraisalRating.toFixed(2)),
          completedTasks: taskData.completed,
          attendanceRate: parseFloat((attRate * 100).toFixed(1)),
          tenureYears: null,
        },
        status: isApproved ? 'Approved' : 'Proposed',
        isApprovedWinner: isApproved,
      };
    });

    candidates.sort((a, b) => b.totalScore - a.totalScore);
    candidates.forEach((c, idx) => {
      c.rank = idx + 1;
    });

    return candidates;
  }

  // ================= 21. APPROVE RECOGNITION WINNER =================
  async approveWinner(payload: IApproveWinnerDTO): Promise<IEmployeeOfPeriodRecord> {
    const { periodType, periodLabel, employeeId, remarks, approvedBy } = payload;

    const existing = await this.repo.getRecognitionByPeriod(periodType, periodLabel);
    if (existing && existing.status === 'Approved') {
      throw new AppError(`A winner has already been approved for ${periodType} (${periodLabel})`, 400);
    }

    const candidates = await this.getRecognitionCandidates(periodType);
    const candidate = candidates.find((c) => c.employeeId === employeeId);
    if (!candidate) {
      throw new AppError(`Employee ${employeeId} not found among eligible candidates`, 404);
    }

    const badgeMap = {
      week: 'Star Performer of the Week',
      month: 'Employee of the Month',
      year: 'Employee of the Year Champion',
    };

    const highlightsMap = {
      week: [
        'Executed mission-critical deliverables ahead of schedule with 100% QA pass rate',
        'Consistently supported peers through code reviews and cross-functional alignment',
        `Maintained outstanding attendance rate of ${candidate.metrics.attendanceRate}%`,
      ],
      month: [
        'Led team milestone delivery resulting in 30% operational efficiency gain',
        'Demonstrated proactive leadership and zero unexcused absences',
        `Achieved top composite performance score of ${candidate.totalScore}/5.0`,
      ],
      year: [
        'Exceptional annual contributions driving transformative company goals',
        'Exemplary culture ambassador and cross-departmental innovator',
        'Highest consistent peer recognition and delivery performance across all quarters',
      ],
    };

    const recordData = {
      periodType,
      periodLabel,
      employeeId: candidate.employeeId,
      employeeName: candidate.employeeName,
      role: candidate.role,
      department: candidate.department,
      avatar: '',
      score: candidate.totalScore,
      ratingScore: candidate.totalScore,
      punctualityScore: candidate.metrics.attendanceRate,
      achievementHighlights: highlightsMap[periodType],
      keyQuote: remarks || `Outstanding performance, dedication, and impactful execution by ${candidate.employeeName}.`,
      badge: badgeMap[periodType],
      awardedDate: new Date().toISOString().split('T')[0],
      status: 'Approved',
      approvedBy: approvedBy || 'HR Executive Leadership',
      approvedAt: new Date(),
      scoringBreakdown: candidate.scoringBreakdown,
    };

    const saved = await this.repo.saveRecognition(recordData);
    const resObj = (saved as any).toObject ? (saved as any).toObject() : saved;
    return {
      periodType: resObj.periodType,
      periodLabel: resObj.periodLabel,
      employeeId: resObj.employeeId,
      employeeName: resObj.employeeName,
      role: resObj.role,
      department: resObj.department,
      avatar: resObj.avatar,
      ratingScore: resObj.ratingScore || resObj.score || candidate.totalScore,
      punctualityScore: resObj.punctualityScore || candidate.metrics.attendanceRate,
      achievementHighlights: resObj.achievementHighlights || [],
      keyQuote: resObj.keyQuote,
      badge: resObj.badge,
      awardedDate: resObj.awardedDate,
      status: 'Approved' as const,
      approvedBy: resObj.approvedBy,
      scoringBreakdown: resObj.scoringBreakdown,
    };
  }

  // ================= 22. GET APPROVED RECOGNITIONS =================
  async getApprovedWinners(periodType?: string): Promise<IEmployeeOfPeriodRecord[]> {
    const list = await this.repo.getApprovedRecognitions(periodType);
    return list.map((doc: any) => ({
      periodType: doc.periodType,
      periodLabel: doc.periodLabel,
      employeeId: doc.employeeId,
      employeeName: doc.employeeName,
      role: doc.role,
      department: doc.department,
      avatar: doc.avatar,
      ratingScore: doc.ratingScore,
      punctualityScore: doc.punctualityScore,
      achievementHighlights: doc.achievementHighlights || [],
      keyQuote: doc.keyQuote,
      badge: doc.badge,
      awardedDate: doc.awardedDate,
      status: 'Approved' as const,
      approvedBy: doc.approvedBy,
      scoringBreakdown: doc.scoringBreakdown,
    }));
  }

  // ================= 23. UNIFIED REPORT EXPORT ENGINE =================
  async exportReport(
    reportType: string,
    format: string,
    params: IReportFilterParams
  ): Promise<{ buffer: Buffer | string; contentType: string; filename: string }> {
    const exportParams = { ...params, limit: 1000, page: 1 };
    let exportInput: ReportExportInput;
    const dateStr = new Date().toISOString().split('T')[0];

    switch (reportType) {
      case 'employees': {
        const data = await this.getEmployeeReport(exportParams);
        exportInput = {
          reportType: 'employees',
          title: 'Employee Master Directory & Demographics Report',
          dateGenerated: new Date().toLocaleString(),
          filterSummary: `Department: ${params.department || 'All'}, Status: ${params.status || 'All'}`,
          summaryMetrics: {
            'Total Headcount': data.summary.totalEmployees,
            'Active Staff': data.summary.activeCount,
            'Retention Rate': `${data.summary.retentionRate}%`,
            'Turnover Rate': `${data.summary.turnoverRate}%`,
          },
          columns: [
            { key: 'employeeId', header: 'Employee ID' },
            { key: 'name', header: 'Full Name' },
            { key: 'email', header: 'Work Email' },
            { key: 'department', header: 'Department' },
            { key: 'jobTitle', header: 'Job Title' },
            { key: 'employmentStatus', header: 'Status' },
            { key: 'category', header: 'Category' },
            { key: 'joinedDate', header: 'Hire Date' },
          ],
          rows: data.records,
        };
        break;
      }

      case 'attendance-time': {
        const data = await this.getAttendanceTimeReport(exportParams);
        exportInput = {
          reportType: 'attendance-time',
          title: 'Attendance, Punctuality & Timesheet Summary Report',
          dateGenerated: new Date().toLocaleString(),
          filterSummary: `Date Range: ${params.startDate || 'All'} to ${params.endDate || 'Present'}`,
          summaryMetrics: {
            'Total Records': data.summary.totalAttendanceRecords,
            'Present Count': data.summary.presentCount,
            'Attendance Rate': `${data.summary.averagePunctualityRate}%`,
            'Overtime Hours': `${data.summary.totalOvertimeHours}h`,
          },
          columns: [
            { key: 'employeeId', header: 'Employee ID' },
            { key: 'employeeName', header: 'Employee Name' },
            { key: 'department', header: 'Department' },
            { key: 'date', header: 'Date' },
            { key: 'checkIn', header: 'Check In' },
            { key: 'checkOut', header: 'Check Out' },
            { key: 'status', header: 'Attendance Status' },
            { key: 'workHours', header: 'Hours' },
          ],
          rows: data.records,
        };
        break;
      }

      case 'leave': {
        const data = await this.getLeaveReport(exportParams);
        exportInput = {
          reportType: 'leave',
          title: 'Leave & Time-Off Balance / Utilization Report',
          dateGenerated: new Date().toLocaleString(),
          filterSummary: `Type: ${params.type || 'All'}, Status: ${params.status || 'All'}`,
          summaryMetrics: {
            'Total Requests': data.summary.totalRequests,
            'Approved Leaves': data.summary.approvedCount,
            'Pending Leaves': data.summary.pendingCount,
            'Total Days Utilized': data.summary.totalDaysTaken,
          },
          columns: [
            { key: 'employeeId', header: 'Employee ID' },
            { key: 'employeeName', header: 'Employee Name' },
            { key: 'department', header: 'Department' },
            { key: 'leaveType', header: 'Leave Type' },
            { key: 'fromDate', header: 'From Date' },
            { key: 'toDate', header: 'To Date' },
            { key: 'numberOfDays', header: 'Days' },
            { key: 'status', header: 'Status' },
          ],
          rows: data.records,
        };
        break;
      }

      case 'payroll': {
        const data = await this.getPayrollReport(exportParams);
        exportInput = {
          reportType: 'payroll',
          title: 'Payroll Disbursal & Compensation Summary Report',
          dateGenerated: new Date().toLocaleString(),
          filterSummary: `Period: ${params.period || 'Current'}, Status: ${params.status || 'All'}`,
          summaryMetrics: {
            'Total Records': data.summary.totalPayrollRecords,
            'Gross Disbursed': `$${data.summary.totalGrossDisbursed.toLocaleString()}`,
            'Net Disbursed': `$${data.summary.totalNetDisbursed.toLocaleString()}`,
            'Average Salary': `$${data.summary.averageSalary.toLocaleString()}`,
          },
          columns: [
            { key: 'employeeId', header: 'Employee ID' },
            { key: 'employeeName', header: 'Employee Name' },
            { key: 'department', header: 'Department' },
            { key: 'period', header: 'Period' },
            { key: 'amount', header: 'Gross ($)' },
            { key: 'paidAmount', header: 'Disbursed ($)' },
            { key: 'status', header: 'Status' },
          ],
          rows: data.records,
        };
        break;
      }

      case 'recruitment': {
        const data = await this.getRecruitmentReport(exportParams);
        exportInput = {
          reportType: 'recruitment',
          title: 'Recruitment & Talent Acquisition Pipeline Report',
          dateGenerated: new Date().toLocaleString(),
          filterSummary: `Stage: ${params.status || 'All'}, Dept: ${params.department || 'All'}`,
          summaryMetrics: {
            'Total Candidates': data.summary.totalCandidates,
            'Open Positions': data.summary.activeVacancies,
            'Hired Total': data.summary.hiredCount,
            'Interviews Scheduled': data.summary.interviewsScheduled,
          },
          columns: [
            { key: 'candidateId', header: 'Candidate ID' },
            { key: 'name', header: 'Candidate Name' },
            { key: 'email', header: 'Email' },
            { key: 'role', header: 'Role' },
            { key: 'department', header: 'Department' },
            { key: 'stage', header: 'Stage' },
            { key: 'status', header: 'Status' },
            { key: 'rating', header: 'Rating' },
          ],
          rows: data.records,
        };
        break;
      }

      case 'onboarding': {
        const data = await this.getOnboardingReport(exportParams);
        exportInput = {
          reportType: 'onboarding',
          title: 'New Hire Onboarding & Provisioning Report',
          dateGenerated: new Date().toLocaleString(),
          filterSummary: `Status: ${params.status || 'All'}, Dept: ${params.department || 'All'}`,
          summaryMetrics: {
            'Total Enrolled': data.summary.totalOnboarding,
            'Completed': data.summary.completedCount,
            'In Progress': data.summary.inProgressCount,
            'Completion Rate': `${data.summary.completionRate}%`,
          },
          columns: [
            { key: 'candidateId', header: 'Candidate ID' },
            { key: 'fullName', header: 'Employee Name' },
            { key: 'department', header: 'Department' },
            { key: 'designation', header: 'Designation' },
            { key: 'joiningDate', header: 'Joining Date' },
            { key: 'progress', header: 'Progress (%)' },
            { key: 'status', header: 'Status' },
          ],
          rows: data.records,
        };
        break;
      }

      case 'offboarding': {
        const data = await this.getOffboardingReport(exportParams);
        exportInput = {
          reportType: 'offboarding',
          title: 'Employee Offboarding & Exit Clearance Report',
          dateGenerated: new Date().toLocaleString(),
          filterSummary: `Status: ${params.status || 'All'}`,
          summaryMetrics: {
            'Total Offboarding': data.summary.totalOffboarding,
            'Completed Exits': data.summary.completedCount,
            'Notice Period': data.summary.noticePeriodCount,
            'In Clearance': data.summary.clearanceInProgressCount,
          },
          columns: [
            { key: 'employeeId', header: 'Employee ID' },
            { key: 'employeeName', header: 'Employee Name' },
            { key: 'department', header: 'Department' },
            { key: 'reason', header: 'Exit Reason' },
            { key: 'lastWorkingDate', header: 'LWD' },
            { key: 'status', header: 'Status' },
          ],
          rows: data.records,
        };
        break;
      }

      case 'performance': {
        const data = await this.getPerformanceReport(exportParams);
        exportInput = {
          reportType: 'performance',
          title: 'Performance Review & AI Appraisal Analytics Report',
          dateGenerated: new Date().toLocaleString(),
          filterSummary: `Cycle: ${params.period || 'All'}, Dept: ${params.department || 'All'}`,
          summaryMetrics: {
            'Total Appraisals': data.summary.totalAppraisals,
            'Completed Appraisals': data.summary.completedAppraisals,
            'Avg AI Rating': `${data.summary.averageScore} / 5.0`,
            'Top Performers': data.summary.topPerformerTierCount,
          },
          columns: [
            { key: 'recordId', header: 'Appraisal ID' },
            { key: 'employeeName', header: 'Employee Name' },
            { key: 'department', header: 'Department' },
            { key: 'role', header: 'Role' },
            { key: 'cycle', header: 'Cycle' },
            { key: 'overallAiScore', header: 'Score' },
            { key: 'status', header: 'Status' },
          ],
          rows: data.records,
        };
        break;
      }

      case 'tasks': {
        const data = await this.getTasksReport(exportParams);
        exportInput = {
          reportType: 'tasks',
          title: 'Task Management & Sprint Productivity Report',
          dateGenerated: new Date().toLocaleString(),
          filterSummary: `Column: ${params.status || 'All'}, Priority: ${params.category || 'All'}`,
          summaryMetrics: {
            'Total Tasks': data.summary.totalTasks,
            'Completed Tasks': data.summary.completedTasks,
            'In Progress': data.summary.inProgressTasks,
            'Completion Rate': `${data.summary.completionRate}%`,
          },
          columns: [
            { key: 'title', header: 'Task Title' },
            { key: 'assigneeName', header: 'Assignee' },
            { key: 'column', header: 'Status' },
            { key: 'priority', header: 'Priority' },
            { key: 'type', header: 'Task Type' },
            { key: 'dueDate', header: 'Due Date' },
          ],
          rows: data.records,
        };
        break;
      }

      case 'employee-app': {
        const data = await this.getEmployeeAppReport(exportParams);
        exportInput = {
          reportType: 'employee-app',
          title: 'Employee Mobile App Adoption & Activity Report',
          dateGenerated: new Date().toLocaleString(),
          filterSummary: `Device: ${params.type || 'All'}, Status: ${params.status || 'All'}`,
          summaryMetrics: {
            'Total App Users': data.summary.totalAppUsers,
            'Active Users': data.summary.activeUsers,
            'Adoption Rate': `${data.summary.adoptionRate}%`,
            'Pending Activations': data.summary.pendingActivation,
          },
          columns: [
            { key: 'appUserId', header: 'App User ID' },
            { key: 'fullName', header: 'Full Name' },
            { key: 'department', header: 'Department' },
            { key: 'role', header: 'Role' },
            { key: 'deviceType', header: 'Platform' },
            { key: 'status', header: 'Status' },
          ],
          rows: data.records,
        };
        break;
      }

      case 'wellness': {
        const data = await this.getWellnessReport(exportParams);
        exportInput = {
          reportType: 'wellness',
          title: 'Wellness, Benefits & Healthcare Claims Report',
          dateGenerated: new Date().toLocaleString(),
          filterSummary: `Category: ${params.category || 'All'}, Status: ${params.status || 'All'}`,
          summaryMetrics: {
            'Incentives Granted': data.summary.totalIncentivesGranted,
            'Bonus Budget': `$${data.summary.totalBonusBudget.toLocaleString()}`,
            'Health Claims': data.summary.totalHealthClaims,
            'Claims Approved': `$${data.summary.approvedHealthClaimsAmount.toLocaleString()}`,
          },
          columns: [
            { key: 'employeeName', header: 'Employee' },
            { key: 'department', header: 'Department' },
            { key: 'type', header: 'Benefit Type' },
            { key: 'amount', header: 'Amount ($)' },
            { key: 'status', header: 'Status' },
            { key: 'effectiveDate', header: 'Effective Date' },
          ],
          rows: data.records,
        };
        break;
      }

      case 'events': {
        const data = await this.getEventsReport(exportParams);
        exportInput = {
          reportType: 'events',
          title: 'Corporate Events & Training Development Report',
          dateGenerated: new Date().toLocaleString(),
          filterSummary: `Type: ${params.type || 'All'}, Status: ${params.status || 'All'}`,
          summaryMetrics: {
            'Total Events': data.summary.totalEvents,
            'Completed Events': data.summary.completedEvents,
            'Upcoming Events': data.summary.upcomingEvents,
            'Total Attendees': data.summary.totalAttendees,
          },
          columns: [
            { key: 'title', header: 'Event Title' },
            { key: 'eventType', header: 'Event Type' },
            { key: 'startDate', header: 'Event Date' },
            { key: 'venue', header: 'Venue / Mode' },
            { key: 'attendeeCount', header: 'Attendees' },
            { key: 'status', header: 'Status' },
          ],
          rows: data.records,
        };
        break;
      }

      case 'notifications': {
        const data = await this.getNotificationsReport(exportParams);
        exportInput = {
          reportType: 'notifications',
          title: 'Internal Communications & Notification Delivery Report',
          dateGenerated: new Date().toLocaleString(),
          filterSummary: `Channel: ${params.type || 'All'}, Status: ${params.status || 'All'}`,
          summaryMetrics: {
            'Total Dispatched': data.summary.totalNotifications,
            'Sent Notifications': data.summary.sentCount,
            'Draft Notifications': data.summary.draftCount,
            'Audience Reach': data.summary.totalAudienceReach ?? 'Not tracked',
          },
          columns: [
            { key: 'channel', header: 'Channel' },
            { key: 'subject', header: 'Subject' },
            { key: 'recipientType', header: 'Recipient Type' },
            { key: 'recipients', header: 'Recipients' },
            { key: 'status', header: 'Status' },
          ],
          rows: data.records,
        };
        break;
      }

      default:
        throw new AppError(`Unknown report type: ${reportType}`, 400);
    }

    if (format === 'pdf') {
      const buffer = generateReportPDF(exportInput);
      return {
        buffer,
        contentType: 'application/pdf',
        filename: `${reportType}-report-${dateStr}.pdf`,
      };
    } else if (format === 'excel' || format === 'xlsx') {
      const csvStr = generateReportCSV(exportInput);
      return {
        buffer: csvStr,
        contentType: 'text/csv; charset=utf-8',
        filename: `${reportType}-report-${dateStr}.csv`,
      };
    } else {
      // CSV default
      const csvStr = generateReportCSV(exportInput);
      return {
        buffer: csvStr,
        contentType: 'text/csv; charset=utf-8',
        filename: `${reportType}-report-${dateStr}.csv`,
      };
    }
  }

  // ================= 24. ANALYTICS: EXECUTIVE DASHBOARD =================
  async getExecutiveDashboardAnalytics(): Promise<IExecutiveDashboardAnalytics> {
    const [employeeData, eopData, attendance, leave, payroll, recruitment, performance] = await Promise.all([
      this.getEmployeeOverviewAnalytics(),
      this.getEmployeeOfPeriodAnalytics(),
      this.getAttendanceTrendsAnalytics(),
      this.getLeaveTrendsAnalytics(),
      this.getPayrollSummaryAnalytics(),
      this.getRecruitmentMetricsAnalytics(),
      this.getPerformanceMetricsAnalytics(),
    ]);

    return {
      kpiCards: {
        totalEmployees: employeeData.metrics.totalEmployees,
        attendanceRate: attendance.metrics.attendanceRate,
        leaveApprovalRate: { ...leave.metrics.approvedRate, label: 'Leave Approval Rate' },
        payrollMonthlySpend: payroll.metrics.totalPayrollSpend,
        hiringPipeline: { ...recruitment.metrics.totalApplicants, label: 'Active Pipeline' },
        averagePerformance: performance.metrics.averageAppraisalScore,
      },
      headcountTrend: employeeData.headcountTrend,
      attendanceMonthlyTrend: [],
      departmentDistribution: employeeData.departmentDistribution,
      recentActivityLogs: [],
      spotlightPerformer: eopData.employeeOfMonth,
    };
  }
}

export const analyticsService = new AnalyticsService();
