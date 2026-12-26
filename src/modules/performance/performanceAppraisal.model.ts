import mongoose, { Schema } from 'mongoose';
import { IPerformanceAppraisalDocument } from './performanceAppraisal.types';

const CompetencySchema = new Schema(
  {
    skill: { type: String, required: true },
    score: { type: String, required: true },
    status: { type: String, default: 'Meets Expectation' },
    benchmarkScore: { type: String, default: '' },
  },
  { _id: false }
);

const ReportsAiSchema = new Schema(
  {
    overallAiScore: { type: Number, default: 0 },
    peerSentimentRating: { type: Number, default: 0 },
    competenciesMetCount: { type: Number, default: 0 },
    totalCompetenciesCount: { type: Number, default: 0 },
    performanceTier: { type: String, default: '' },
    competencies: [CompetencySchema],
    summary: { type: String, default: '' },
    strengths: { type: [String], default: [] },
    weaknesses: { type: [String], default: [] },
    skillGaps: { type: [String], default: [] },
    recommendations: { type: [String], default: [] },
    leadershipOpportunities: { type: [String], default: [] },
    dataSources: { type: [String], default: [] },
    lastGeneratedDate: { type: String, default: () => new Date().toISOString().split('T')[0] },
  },
  { _id: false }
);

const AttendanceLogSchema = new Schema(
  {
    month: { type: String, required: true },
    shiftAdherence: { type: String, default: '' },
    punctualityPct: { type: Number, default: 0 },
    notes: { type: String, default: '' },
    presentDays: { type: Number, default: 0 },
    absentDays: { type: Number, default: 0 },
    lateDays: { type: Number, default: 0 },
  },
  { _id: false }
);

const AttendanceTimeSchema = new Schema(
  {
    punctualityScore: { type: Number, default: 0 },
    streakStatus: { type: String, default: '' },
    overtimeHoursPerMonth: { type: Number, default: 0 },
    overtimeContribution: { type: String, default: '' },
    velocityMultiplier: { type: String, default: '' },
    velocityNotes: { type: String, default: '' },
    attendanceImpactScore: { type: Number, default: 0 },
    totalWorkingDays: { type: Number, default: 0 },
    presentDays: { type: Number, default: 0 },
    absentDays: { type: Number, default: 0 },
    lateArrivals: { type: Number, default: 0 },
    tasksCompleted: { type: Number, default: 0 },
    onTimeTaskPercentage: { type: Number, default: 0 },
    logs: [AttendanceLogSchema],
  },
  { _id: false }
);

const SmartWorkInitiativeSchema = new Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    category: { type: String, default: 'Automation' },
    hoursSaved: { type: Number, default: 0 },
    estimatedHoursSaved: { type: Number, default: 0 },
    actualHoursSaved: { type: Number, default: 0 },
    date: { type: String, default: () => new Date().toISOString().split('T')[0] },
    status: { type: String, default: 'Active' },
    supportingDocUrl: { type: String, default: '' },
  },
  { _id: false }
);

const SmartWorkSchema = new Schema(
  {
    automatedWorkflowsCount: { type: Number, default: 0 },
    hoursSavedPerMonth: { type: Number, default: 0 },
    focusHoursRatio: { type: Number, default: 0 },
    deepWorkBalanceNote: { type: String, default: '' },
    initiatives: [SmartWorkInitiativeSchema],
  },
  { _id: false }
);

const BehavioralTraitSchema = new Schema(
  {
    trait: { type: String, required: true },
    score: { type: Number, required: true },
    level: { type: String, default: 'High' },
    benchmark: { type: String, default: '' },
    interpretation: { type: String, default: '' },
  },
  { _id: false }
);

const PsychometricSchema = new Schema(
  {
    assessmentId: { type: String, default: '' },
    assessmentDate: { type: String, default: '' },
    discProfileArchetype: { type: String, default: '' },
    archetypeDescription: { type: String, default: '' },
    dScore: { type: Number, default: 0 },
    iScore: { type: Number, default: 0 },
    sScore: { type: Number, default: 0 },
    cScore: { type: Number, default: 0 },
    resultProfile: { type: String, default: '' },
    cognitivePercentile: { type: Number, default: 0 },
    cognitiveNotes: { type: String, default: '' },
    eqScore: { type: Number, default: 0 },
    eqMax: { type: Number, default: 150 },
    eqNotes: { type: String, default: '' },
    consentGiven: { type: Boolean, default: false },
    behavioralTraits: [BehavioralTraitSchema],
  },
  { _id: false }
);

const EsopItemSchema = new Schema(
  {
    sopId: { type: String, required: true },
    title: { type: String, required: true },
    version: { type: String, default: '1.0' },
    status: { type: String, default: 'Active' },
    updatedDate: { type: String, default: '' },
    acknowledged: { type: Boolean, default: false },
    acknowledgedAt: { type: String },
    docUrl: { type: String },
    complianceNotes: { type: String, default: '' },
  },
  { _id: false }
);

const EsopsSchema = new Schema(
  {
    sops: [EsopItemSchema],
    compliancePercentage: { type: Number, default: 0 },
    acknowledgedCount: { type: Number, default: 0 },
    totalAssigned: { type: Number, default: 0 },
  },
  { _id: false }
);

const ReviewSectionSchema = new Schema(
  {
    cycle: { type: String, default: 'Q3 2026' },
    selfAppraisal: {
      status: {
        type: String,
        enum: ['Not Started', 'In Progress', 'Submitted', 'Completed'],
        default: 'Not Started',
      },
      score: { type: Number, default: 0 },
      comments: { type: String, default: '' },
      strengths: { type: String, default: '' },
      improvementAreas: { type: String, default: '' },
      keyDeliverables: { type: String, default: '' },
      challengesFaced: { type: String, default: '' },
      supportingEvidence: { type: String, default: '' },
      submittedAt: { type: String, default: () => new Date().toISOString().split('T')[0] },
    },
    managerReview: {
      status: {
        type: String,
        enum: ['Pending', 'In Progress', 'Signed Off'],
        default: 'Pending',
      },
      score: { type: Number, default: 0 },
      reviewerName: { type: String, default: '' },
      comments: { type: String, default: '' },
      promotionRecommended: { type: Boolean, default: false },
      developmentPlan: { type: String, default: '' },
      signedAt: { type: String },
    },
    hrCalibration: {
      status: {
        type: String,
        enum: ['Scheduled', 'In Progress', 'Completed'],
        default: 'Scheduled',
      },
      scheduledDate: { type: String, default: '' },
      finalRating: { type: Number, default: 0 },
      statusNotes: { type: String, default: '' },
      calibratedBy: { type: String, default: '' },
      calibrationNotes: { type: String, default: '' },
      calibratedAt: { type: String },
    },
  },
  { _id: false }
);

const Feedback360ItemSchema = new Schema(
  {
    id: { type: String, required: true },
    reviewerId: { type: String },
    reviewerName: { type: String, required: true },
    reviewerRole: { type: String, default: 'Peer' },
    relationship: { type: String, default: 'Peer' },
    isAnonymous: { type: Boolean, default: false },
    score: { type: Number, default: 0 },
    comments: { type: String, required: true },
    date: { type: String, default: () => new Date().toISOString().split('T')[0] },
  },
  { _id: false }
);

const EndorsementItemSchema = new Schema(
  {
    id: { type: String, required: true },
    from: { type: String, required: true },
    role: { type: String, default: 'Colleague' },
    text: { type: String, required: true },
    date: { type: String, default: () => new Date().toISOString().split('T')[0] },
    recommendationType: { type: String, default: 'Promotion' },
    verified: { type: Boolean, default: false },
    evidenceUrl: { type: String, default: '' },
  },
  { _id: false }
);

const ReferencesSchema = new Schema(
  {
    endorsements: [EndorsementItemSchema],
  },
  { _id: false }
);

const HipoMilestoneSchema = new Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    targetDate: { type: String, required: true },
    assignedMentor: { type: String, default: '' },
    progress: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['Pending', 'In Progress', 'Completed'],
      default: 'In Progress',
    },
  },
  { _id: false }
);

const SpecialStrategySchema = new Schema(
  {
    hipoTrack: {
      nominated: { type: Boolean, default: false },
      nominatorName: { type: String, default: '' },
      nominationDate: { type: String, default: '' },
      nominationReason: { type: String, default: '' },
      trackName: { type: String, default: '' },
      description: {
        type: String,
        default: '',
      },
      roadmapStatus: { type: String, default: '' },
      status: { type: String, default: 'Not Nominated' },
      milestones: {
        type: [HipoMilestoneSchema],
        default: [],
      },
    },
    retentionGrant: {
      eligible: { type: Boolean, default: false },
      grantName: { type: String, default: '' },
      description: {
        type: String,
        default: '',
      },
      grantAmount: { type: Number, default: 0 },
      grantUnits: { type: Number, default: 0 },
      approvalStatus: { type: String, default: 'Not Requested' },
      grantDate: { type: String, default: '' },
      vestingSchedule: { type: String, default: '' },
      vestingStatus: { type: String, default: '' },
      agreementExpiry: { type: String, default: '' },
    },
  },
  { _id: false }
);

const AnalyticsAiSchema = new Schema(
  {
    predictedTrajectoryGrowth: { type: String, default: '' },
    trajectoryGrowthTier: { type: String, default: '' },
    attritionRiskPct: { type: Number, default: 0 },
    attritionRiskLevel: { type: String, default: '' },
    retentionLikelihood: { type: String, default: '' },
    leadershipReadinessScore: { type: Number, default: 0 },
    promotionReadiness: { type: String, default: '' },
    aiSummary: {
      type: String,
      default: '',
    },
    confidenceLevel: { type: String, default: '' },
    influencingFactors: {
      type: [String],
      default: [],
    },
  },
  { _id: false }
);

const ApprovalHistorySchema = new Schema(
  {
    step: { type: String, required: true },
    actorName: { type: String, required: true },
    actorRole: { type: String, required: true },
    action: { type: String, required: true },
    comment: { type: String },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const PerformanceAppraisalSchema = new Schema<IPerformanceAppraisalDocument>(
  {
    recordId: { type: String, required: true, unique: true, index: true },
    employeeName: { type: String, required: true, trim: true, index: true },
    employeeId: { type: String, trim: true, index: true },
    departmentId: { type: String, trim: true, index: true },
    role: { type: String, required: true, trim: true },
    department: { type: String, required: true, trim: true, index: true },
    cycle: { type: String, default: 'Q3 2026', index: true },
    cycleId: { type: String, trim: true, index: true },
    status: {
      type: String,
      enum: ['Draft', 'Self Review Pending', 'Manager Review Pending', 'In Calibration', 'Approved', 'Completed'],
      default: 'Manager Review Pending',
      index: true,
    },
    reportsAi: { type: ReportsAiSchema, default: () => ({}) },
    attendanceTime: { type: AttendanceTimeSchema, default: () => ({}) },
    smartWork: { type: SmartWorkSchema, default: () => ({}) },
    psychometric: { type: PsychometricSchema, default: () => ({}) },
    eSops: { type: EsopsSchema, default: () => ({}) },
    review: { type: ReviewSectionSchema, default: () => ({}) },
    feedback360: { type: [Feedback360ItemSchema], default: [] },
    references: { type: ReferencesSchema, default: () => ({}) },
    strategy: { type: SpecialStrategySchema, default: () => ({}) },
    analyticsAi: { type: AnalyticsAiSchema, default: () => ({}) },
    approvalHistory: { type: [ApprovalHistorySchema], default: [] },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret: any) => {
        ret.id = ret._id.toString();
        return ret;
      },
    },
  }
);

// Indexes
PerformanceAppraisalSchema.index({ employeeId: 1, cycle: 1 });
PerformanceAppraisalSchema.index({ department: 1, status: 1 });
PerformanceAppraisalSchema.index({ createdAt: -1 });

export const PerformanceAppraisalModel = mongoose.model<IPerformanceAppraisalDocument>(
  'PerformanceAppraisal',
  PerformanceAppraisalSchema
);
