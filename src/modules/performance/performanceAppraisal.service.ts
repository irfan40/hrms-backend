import { escapeRegex } from '../../common/utils/regex';
import {
  performanceAppraisalRepository,
  PerformanceAppraisalRepository,
} from './performanceAppraisal.repository';
import {
  CreateAppraisalDTO,
  AppraisalQueryParams,
  IPerformanceAppraisalRecord,
  IPerformanceAppraisalDocument,
  AppraisalReportsSummary,
  IEndorsementItem,
  IFeedback360Item,
  ICompetencyItem,
} from './performanceAppraisal.types';
import {
  IAppraisalCycle,
  IAppraisalCycleDocument,
  CreateAppraisalCycleDTO,
} from './appraisalCycle.types';
import { AppError } from '../../common/errors/AppError';
import { EmployeeModel } from '../employee/employee.model';
import { AttendanceModel } from '../time/attendance/attendance.model';
import { TaskModel } from '../tasks/tasks.model';
import { demoSeedEnabled } from '../../common/utils/demoSeed';

export class PerformanceAppraisalService {
  constructor(private repo: PerformanceAppraisalRepository = performanceAppraisalRepository) {}

  async getAll(params: AppraisalQueryParams): Promise<{ items: IPerformanceAppraisalDocument[]; total: number }> {
    return this.repo.findAll(params);
  }

  async getById(id: string): Promise<IPerformanceAppraisalDocument> {
    const record = await this.repo.findById(id);
    if (!record) {
      throw AppError.notFound(`Performance appraisal record with id ${id} not found`);
    }
    return record;
  }

  async create(data: CreateAppraisalDTO, user?: any): Promise<IPerformanceAppraisalDocument> {
    // 1. Check if employee exists in EmployeeModel to enrich and validate
    let employeeId = data.employeeId;
    let employeeName = data.employeeName;
    let role = data.role;
    let department = data.department;

    if (employeeId) {
      const emp = await EmployeeModel.findOne({
        $or: [
          { employeeId },
          { _id: employeeId.match(/^[0-9a-fA-F]{24}$/) ? employeeId : undefined },
        ],
      }).exec();

      if (emp) {
        employeeName = emp.name || `${emp.firstName} ${emp.lastName}`.trim();
        role = emp.jobTitle || role;
        department = emp.department || department;
        employeeId = emp.employeeId;
      } else {
        throw AppError.notFound(`Employee not found with id ${employeeId}`);
      }
    } else {
      throw AppError.badRequest('employeeId is required to create an appraisal');
    }

    const cycle = data.cycle || 'Q3 2026';

    // 2. Prevent overlapping active cycles for the same employee
    const existing = await this.repo.findByEmployeeAndCycle(employeeId, cycle);
    if (existing) {
      throw AppError.conflict(
        `An appraisal record already exists for ${employeeName} (${employeeId}) in cycle ${cycle}`
      );
    }

    const count = (await this.repo.findAll({})).total + 1;
    const recordId = `APP-${cycle.replace(/\s+/g, '-').toUpperCase()}-${String(count).padStart(3, '0')}`;

    const newRecord: Partial<IPerformanceAppraisalRecord> = {
      recordId,
      employeeName,
      employeeId,
      departmentId: data.departmentId,
      role,
      department,
      cycle,
      cycleId: data.cycleId,
      status: data.status || 'Manager Review Pending',
      reportsAi: {
        overallAiScore: 0,
        peerSentimentRating: 0,
        competenciesMetCount: 0,
        totalCompetenciesCount: 0,
        performanceTier: '',
        competencies: [],
        summary: '',
        strengths: [],
        weaknesses: [],
        skillGaps: [],
        recommendations: [],
        leadershipOpportunities: [],
        dataSources: [],
      },
      attendanceTime: {
        punctualityScore: 0,
        streakStatus: '',
        overtimeHoursPerMonth: 0,
        overtimeContribution: '',
        velocityMultiplier: '',
        velocityNotes: '',
        attendanceImpactScore: 0,
        totalWorkingDays: 0,
        presentDays: 0,
        absentDays: 0,
        lateArrivals: 0,
        tasksCompleted: 0,
        onTimeTaskPercentage: 0,
        logs: [],
      },
      smartWork: {
        automatedWorkflowsCount: 0,
        hoursSavedPerMonth: 0,
        focusHoursRatio: 0,
        deepWorkBalanceNote: '',
        initiatives: [],
      },
      psychometric: {
        consentGiven: false,
        behavioralTraits: [],
      } as any,
      eSops: {
        sops: [],
        compliancePercentage: 0,
      } as any,
      review: {
        cycle,
        selfAppraisal: { status: 'Not Started' },
        managerReview: { status: 'Pending', reviewerName: '' },
        hrCalibration: { status: 'Scheduled' },
      } as any,
      feedback360: [],
      references: {
        endorsements: [],
      },
      strategy: {
        hipoTrack: { nominated: false, status: 'Not Nominated', milestones: [] },
        retentionGrant: { eligible: false, approvalStatus: 'Not Requested' },
      } as any,
      analyticsAi: {
        influencingFactors: [],
      } as any,
      approvalHistory: [
        {
          step: 'Cycle Initiation',
          actorName: user?.name || 'System Admin',
          actorRole: 'HR / Admin',
          action: 'Created Appraisal Record',
          comment: `Initiated appraisal for ${employeeName} in ${cycle}`,
          timestamp: new Date(),
        },
      ],
    };

    return this.repo.create(newRecord);
  }

  async update(id: string, data: Partial<IPerformanceAppraisalRecord>): Promise<IPerformanceAppraisalDocument> {
    const updated = await this.repo.updateById(id, data);
    if (!updated) {
      throw AppError.notFound(`Performance appraisal record with id ${id} not found`);
    }
    return updated;
  }

  /**
   * Section 1: Calculate real AI Evaluation from multi-source appraisal data
   */
  async generateAiReport(id: string): Promise<IPerformanceAppraisalDocument> {
    const record = await this.getById(id);

    // 1. Gather component scores
    const selfScore = record.review?.selfAppraisal?.score || 0;
    const managerScore = record.review?.managerReview?.score || 0;

    // 360 Peer Sentiment
    const feedbackList = record.feedback360 || [];
    let peerSentiment = record.reportsAi?.peerSentimentRating || 0;
    if (feedbackList.length > 0) {
      const avg360 = feedbackList.reduce((acc, f) => acc + f.score, 0) / feedbackList.length;
      peerSentiment = Math.min(100, Math.round((avg360 / 5.0) * 100));
    }

    const punctuality = record.attendanceTime?.punctualityScore || 0;
    const punctualityScoreScaled = (punctuality / 100) * 5.0;

    // Weighted composite calculation:
    // Manager Review: 40%, Self Review: 25%, Peer Sentiment: 20%, Attendance: 15%
    const compositeScore =
      managerScore * 0.4 +
      selfScore * 0.25 +
      (peerSentiment / 20) * 0.2 +
      punctualityScoreScaled * 0.15;

    const overallAiScore = Number(compositeScore.toFixed(2));

    // Performance tier
    let performanceTier = 'Core Contributor Tier';
    if (overallAiScore >= 4.8) {
      performanceTier = 'Top 3% Performance Tier (Exceptional)';
    } else if (overallAiScore >= 4.6) {
      performanceTier = 'Top 5% Performance Tier (Distinguished)';
    } else if (overallAiScore >= 4.3) {
      performanceTier = 'Top 10% Performance Tier (High Performer)';
    }

    // Competencies derived only from the scores recorded on this appraisal
    const rated = (score: number) => (score >= 4.6 ? 'Exceeds Expectation' : score >= 3 ? 'Meets Expectation' : 'Below Expectation');
    const baseCompetencies: ICompetencyItem[] = [];
    if (managerScore > 0) baseCompetencies.push({ skill: 'Manager review', score: `${Math.round(managerScore * 20)}%`, status: rated(managerScore), benchmarkScore: '' } as ICompetencyItem);
    if (selfScore > 0) baseCompetencies.push({ skill: 'Self appraisal', score: `${Math.round(selfScore * 20)}%`, status: rated(selfScore), benchmarkScore: '' } as ICompetencyItem);
    if (feedbackList.length > 0) baseCompetencies.push({ skill: '360 peer feedback', score: `${peerSentiment}%`, status: rated(peerSentiment / 20), benchmarkScore: '' } as ICompetencyItem);
    if (punctuality > 0) baseCompetencies.push({ skill: 'Attendance punctuality', score: `${punctuality}%`, status: rated(punctualityScoreScaled), benchmarkScore: '' } as ICompetencyItem);

    const competenciesMetCount = baseCompetencies.filter((c) => c.status === 'Exceeds Expectation' || c.status === 'Meets Expectation').length;

    const summary = baseCompetencies.length > 0
      ? `${record.employeeName}: composite rating ${overallAiScore}/5.0 for ${record.cycle}, from ${baseCompetencies.map((c) => c.skill.toLowerCase()).join(', ')}.`
      : `No review scores, peer feedback or attendance have been recorded for ${record.employeeName} in ${record.cycle} yet.`;

    const strengths = baseCompetencies.filter((c) => c.status === 'Exceeds Expectation').map((c) => `${c.skill} (${c.score})`);
    const skillGaps = baseCompetencies.filter((c) => c.status === 'Below Expectation').map((c) => `${c.skill} (${c.score})`);
    const recommendations: string[] = [
      ...skillGaps.map((g) => `Set a development goal for ${g}`),
      ...(overallAiScore >= 4.6 ? ['Consider for the next promotion review'] : []),
      ...(managerScore === 0 ? ['Complete the manager review'] : []),
      ...(selfScore === 0 ? ['Complete the self appraisal'] : []),
      ...(feedbackList.length === 0 ? ['Collect 360 peer feedback'] : []),
    ];
    const dataSources = [
      selfScore > 0 && 'Self-Appraisal',
      managerScore > 0 && 'Manager-Review',
      feedbackList.length > 0 && '360-Peer-Feedback',
      punctuality > 0 && 'Attendance-Records',
    ].filter(Boolean) as string[];

    const updatedReportsAi = {
      overallAiScore,
      peerSentimentRating: peerSentiment,
      competenciesMetCount,
      totalCompetenciesCount: baseCompetencies.length,
      performanceTier,
      competencies: baseCompetencies,
      summary,
      strengths,
      weaknesses: skillGaps,
      skillGaps,
      recommendations,
      leadershipOpportunities: [],
      dataSources,
      lastGeneratedDate: new Date().toISOString().split('T')[0],
    };

    return this.update(id, { reportsAi: updatedReportsAi });
  }

  /**
   * Section 2: Sync and calculate actual attendance & time metrics
   */
  async syncAttendanceAndTasks(id: string): Promise<IPerformanceAppraisalDocument> {
    const record = await this.getById(id);

    let punctualityScore = record.attendanceTime?.punctualityScore || 0;
    let totalWorkingDays = 0;
    let presentDays = 0;
    let absentDays = 0;
    let lateArrivals = 0;
    let tasksCompleted = 0;
    let onTimeTaskPercentage = 0;

    // Check if real Attendance records exist for this employee
    let totalTasks = 0;
    if (record.employeeId) {
      const emp = await EmployeeModel.findOne({ employeeId: record.employeeId }).exec();
      const empObjectId = emp?._id;

      const queryConditions: any[] = [
        { employeeName: new RegExp(`^${escapeRegex(String(record.employeeName))}$`, 'i') },
        { remarks: new RegExp(escapeRegex(String(record.employeeName)), 'i') },
      ];
      if (empObjectId) {
        queryConditions.push({ employeeId: empObjectId });
      }

      const attendanceRecords = await AttendanceModel.find({
        $or: queryConditions,
      }).exec();

      if (attendanceRecords.length > 0) {
        totalWorkingDays = attendanceRecords.length;
        presentDays = attendanceRecords.filter((a) => a.status === 'Present').length;
        absentDays = attendanceRecords.filter((a) => a.status === 'Absent').length;
        lateArrivals = attendanceRecords.filter((a) => a.status === 'Late').length;
        punctualityScore = Number(((presentDays / totalWorkingDays) * 100).toFixed(1));
      }

      // Check tasks
      const tasks = await TaskModel.find({
        $or: [
          { assigneeName: record.employeeName },
        ],
      }).exec();

      if (tasks.length > 0) {
        totalTasks = tasks.length;
        tasksCompleted = tasks.filter((t) => t.column === 'completed').length;
        onTimeTaskPercentage = Number(((tasksCompleted / tasks.length) * 100).toFixed(1));
      }
    }

    const currentAtt = record.toObject ? record.toObject().attendanceTime : (record.attendanceTime || {});
    const updatedAttendance = {
      ...currentAtt,
      punctualityScore,
      totalWorkingDays,
      presentDays,
      absentDays,
      lateArrivals,
      tasksCompleted,
      onTimeTaskPercentage,
      streakStatus: totalWorkingDays === 0 ? '' : `${absentDays} absent of ${totalWorkingDays} recorded days`,
      velocityMultiplier: totalTasks === 0 ? '' : `${tasksCompleted} of ${totalTasks} tasks completed`,
      velocityNotes: '',
    };

    return this.update(id, { attendanceTime: updatedAttendance });
  }

  async updateReportsAi(id: string, reportsAiData: Partial<IPerformanceAppraisalRecord['reportsAi']>): Promise<IPerformanceAppraisalDocument> {
    const record = await this.getById(id);
    const current = record.toObject ? record.toObject().reportsAi : (record.reportsAi || {});
    const updatedReportsAi = {
      ...current,
      ...reportsAiData,
      lastGeneratedDate: new Date().toISOString().split('T')[0],
    };
    return this.update(id, { reportsAi: updatedReportsAi });
  }

  async updateAttendanceTime(id: string, data: Partial<IPerformanceAppraisalRecord['attendanceTime']>): Promise<IPerformanceAppraisalDocument> {
    const record = await this.getById(id);
    const current = record.toObject ? record.toObject().attendanceTime : (record.attendanceTime || {});
    const updated = {
      ...current,
      ...data,
    };
    return this.update(id, { attendanceTime: updated });
  }

  async updateSmartWork(id: string, data: Partial<IPerformanceAppraisalRecord['smartWork']>): Promise<IPerformanceAppraisalDocument> {
    const record = await this.getById(id);
    const current = record.toObject ? record.toObject().smartWork : (record.smartWork || {});
    const initiatives = data.initiatives !== undefined ? data.initiatives : current.initiatives || [];
    const totalHours = initiatives.reduce((acc: number, init: any) => acc + (init.hoursSaved || 0), 0);

    const updated = {
      ...current,
      ...data,
      initiatives,
      automatedWorkflowsCount: data.automatedWorkflowsCount !== undefined ? data.automatedWorkflowsCount : initiatives.length,
      hoursSavedPerMonth: data.hoursSavedPerMonth !== undefined ? data.hoursSavedPerMonth : totalHours,
    };
    return this.update(id, { smartWork: updated });
  }

  async updatePsychometric(id: string, data: Partial<IPerformanceAppraisalRecord['psychometric']>): Promise<IPerformanceAppraisalDocument> {
    const record = await this.getById(id);
    const current = record.toObject ? record.toObject().psychometric : (record.psychometric || {});
    const updated = {
      ...current,
      ...data,
    };
    return this.update(id, { psychometric: updated });
  }

  async updateEsops(id: string, sops: IPerformanceAppraisalRecord['eSops']['sops']): Promise<IPerformanceAppraisalDocument> {
    const acknowledgedCount = sops.filter((s) => s.acknowledged).length;
    const totalAssigned = sops.length;
    const compliancePercentage = totalAssigned > 0 ? Math.round((acknowledgedCount / totalAssigned) * 100) : 100;

    return this.update(id, {
      eSops: {
        sops,
        compliancePercentage,
        acknowledgedCount,
        totalAssigned,
      },
    });
  }

  async updateReview(
    id: string,
    reviewData: Partial<IPerformanceAppraisalRecord['review']>,
    user?: any
  ): Promise<IPerformanceAppraisalDocument> {
    const record = await this.getById(id);
    const current = record.toObject ? record.toObject().review : (record.review || {});
    const updatedReview = {
      ...current,
      ...reviewData,
      selfAppraisal: {
        ...current.selfAppraisal,
        ...(reviewData.selfAppraisal || {}),
      },
      managerReview: {
        ...current.managerReview,
        ...(reviewData.managerReview || {}),
      },
      hrCalibration: {
        ...current.hrCalibration,
        ...(reviewData.hrCalibration || {}),
      },
    };

    // Update overall status based on progress
    let newStatus = record.status;
    const history = record.approvalHistory || [];

    if (reviewData.selfAppraisal?.status === 'Submitted' && record.review?.selfAppraisal?.status !== 'Submitted') {
      newStatus = 'Manager Review Pending';
      history.push({
        step: 'Self-Appraisal',
        actorName: record.employeeName,
        actorRole: 'Employee',
        action: 'Submitted Self-Appraisal',
        comment: `Self rating: ${reviewData.selfAppraisal.score ?? 'not given'}/5.0`,
        timestamp: new Date(),
      });
    }

    if (reviewData.managerReview?.status === 'Signed Off' && record.review?.managerReview?.status !== 'Signed Off') {
      newStatus = 'In Calibration';
      history.push({
        step: 'Manager Review',
        actorName: reviewData.managerReview.reviewerName || user?.name || 'Manager',
        actorRole: 'Manager',
        action: 'Signed Off Review',
        comment: `Manager rating: ${reviewData.managerReview.score ?? 'not given'}/5.0`,
        timestamp: new Date(),
      });
    }

    if (reviewData.hrCalibration?.status === 'Completed' && record.review?.hrCalibration?.status !== 'Completed') {
      newStatus = 'Completed';
      history.push({
        step: 'HR Calibration',
        actorName: user?.name || 'HR Operations',
        actorRole: 'HR Lead',
        action: 'Final Calibration Approved',
        comment: `Final calibrated rating: ${reviewData.hrCalibration.finalRating ?? 'not given'}/5.0`,
        timestamp: new Date(),
      });
    }

    return this.update(id, {
      review: updatedReview as any,
      status: newStatus,
      approvalHistory: history,
    });
  }

  async add360Feedback(id: string, feedback: Omit<IFeedback360Item, 'id' | 'date'>): Promise<IPerformanceAppraisalDocument> {
    const newFeedback: IFeedback360Item = {
      id: `FB360-${Date.now()}`,
      reviewerId: feedback.reviewerId,
      reviewerName: feedback.isAnonymous ? 'Anonymous Reviewer' : feedback.reviewerName,
      reviewerRole: feedback.reviewerRole || 'Peer',
      relationship: feedback.relationship || 'Peer',
      isAnonymous: feedback.isAnonymous,
      score: Number(feedback.score) || 0,
      comments: feedback.comments,
      date: new Date().toISOString().split('T')[0],
    };

    const updated = await this.repo.add360Feedback(id, newFeedback);
    if (!updated) {
      throw AppError.notFound(`Appraisal record ${id} not found`);
    }

    // Recalculate peer sentiment
    const allFeedback = updated.feedback360 || [];
    const avgScore = allFeedback.reduce((acc, f) => acc + f.score, 0) / allFeedback.length;
    const newSentiment = Math.min(100, Math.round((avgScore / 5.0) * 100));

    if (updated.reportsAi) {
      updated.reportsAi.peerSentimentRating = newSentiment;
      await updated.save();
    }

    return updated;
  }

  async addEndorsement(id: string, endorsement: Omit<IEndorsementItem, 'id' | 'date'> & { date?: string }): Promise<IPerformanceAppraisalDocument> {
    const record = await this.getById(id);
    const newEndorsement: IEndorsementItem = {
      id: `REF-${Date.now()}`,
      from: endorsement.from,
      role: endorsement.role || 'Colleague',
      text: endorsement.text,
      date: endorsement.date || new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
      recommendationType: endorsement.recommendationType || 'Promotion',
      verified: endorsement.verified ?? true,
      evidenceUrl: endorsement.evidenceUrl,
    };

    const currentEndorsements = record.references?.endorsements || [];
    return this.update(id, {
      references: {
        endorsements: [newEndorsement, ...currentEndorsements],
      },
    });
  }

  async updateStrategy(id: string, strategyData: Partial<IPerformanceAppraisalRecord['strategy']>): Promise<IPerformanceAppraisalDocument> {
    const record = await this.getById(id);
    const current = record.toObject ? record.toObject().strategy : (record.strategy || {});
    const updatedStrategy = {
      ...current,
      ...strategyData,
      hipoTrack: {
        ...current.hipoTrack,
        ...(strategyData.hipoTrack || {}),
      },
      retentionGrant: {
        ...current.retentionGrant,
        ...(strategyData.retentionGrant || {}),
      },
    };
    return this.update(id, { strategy: updatedStrategy as any });
  }

  async updateAnalyticsAi(id: string, analyticsData: Partial<IPerformanceAppraisalRecord['analyticsAi']>): Promise<IPerformanceAppraisalDocument> {
    const record = await this.getById(id);
    const current = record.toObject ? record.toObject().analyticsAi : (record.analyticsAi || {});
    const updatedAnalytics = {
      ...current,
      ...analyticsData,
    };
    return this.update(id, { analyticsAi: updatedAnalytics });
  }

  async delete(id: string): Promise<void> {
    const deleted = await this.repo.deleteById(id);
    if (!deleted) {
      throw AppError.notFound(`Performance appraisal record with id ${id} not found`);
    }
  }

  async getReportsSummary(): Promise<AppraisalReportsSummary> {
    return this.repo.getReportsSummary();
  }

  // --- Appraisal Cycles Operations ---
  async getAllCycles(): Promise<IAppraisalCycleDocument[]> {
    let cycles = await this.repo.findAllCycles();
    if (cycles.length === 0 && demoSeedEnabled()) {
      // Seed default active cycle
      const defaultCycle = await this.repo.createCycle({
        cycleId: 'CYCLE-2026-Q3',
        name: 'Q3 2026 Executive Review',
        financialYear: '2026-2027',
        startDate: '2026-07-01',
        endDate: '2026-09-30',
        submissionDeadline: '2026-09-15',
        reviewDeadline: '2026-09-30',
        eligibleDepartments: ['Engineering', 'Product', 'Operations', 'Human Resources', 'Design'],
        eligibleEmployeeIds: [],
        frequency: 'Quarterly',
        status: 'Active',
        description: 'Q3 Corporate Appraisal Cycle for All Teams',
      });
      cycles = [defaultCycle];
    }
    return cycles;
  }

  async getCycleById(id: string): Promise<IAppraisalCycleDocument> {
    const cycle = await this.repo.findCycleById(id);
    if (!cycle) {
      throw AppError.notFound(`Appraisal cycle with id ${id} not found`);
    }
    return cycle;
  }

  async createCycle(data: CreateAppraisalCycleDTO, user?: any): Promise<IAppraisalCycleDocument> {
    const count = (await this.repo.findAllCycles()).length + 1;
    const cycleId = data.cycleId || `CYCLE-${data.name.replace(/\s+/g, '-').toUpperCase()}-${count}`;

    const newCycle: Partial<IAppraisalCycle> = {
      ...data,
      cycleId,
      createdBy: user?.name || 'System Admin',
    };
    return this.repo.createCycle(newCycle);
  }

  async updateCycle(id: string, data: Partial<IAppraisalCycle>): Promise<IAppraisalCycleDocument> {
    const updated = await this.repo.updateCycleById(id, data);
    if (!updated) {
      throw AppError.notFound(`Appraisal cycle with id ${id} not found`);
    }
    return updated;
  }

  async deleteCycle(id: string): Promise<void> {
    const deleted = await this.repo.deleteCycleById(id);
    if (!deleted) {
      throw AppError.notFound(`Appraisal cycle with id ${id} not found`);
    }
  }

  /**
   * Export Intelligence Report data
   */
  async getExportData(id: string): Promise<any> {
    const record = await this.getById(id);
    return {
      title: `HUREMASO Performance Intelligence Report - ${record.employeeName}`,
      generatedAt: new Date().toISOString(),
      employee: {
        id: record.employeeId,
        name: record.employeeName,
        role: record.role,
        department: record.department,
      },
      appraisal: {
        recordId: record.recordId,
        cycle: record.cycle,
        status: record.status,
        overallScore: record.reportsAi?.overallAiScore,
        tier: record.reportsAi?.performanceTier,
      },
      competencies: record.reportsAi?.competencies || [],
      attendance: record.attendanceTime,
      smartWork: record.smartWork,
      reviewSummary: record.review,
      endorsementsCount: record.references?.endorsements?.length || 0,
      hiPoNominated: record.strategy?.hipoTrack?.nominated || false,
      aiSummary: record.analyticsAi?.aiSummary,
      trajectoryGrowth: record.analyticsAi?.predictedTrajectoryGrowth,
      attritionRisk: record.analyticsAi?.attritionRiskLevel,
    };
  }
}

export const performanceAppraisalService = new PerformanceAppraisalService();
