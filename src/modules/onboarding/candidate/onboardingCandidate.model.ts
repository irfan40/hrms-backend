import { Schema, model } from 'mongoose';
import { IOnboardingCandidateDocument } from '../onboarding.types';

const defaultVerificationItem = {
  status: 'Pending',
  verifiedBy: '',
  verifiedAt: '',
  notes: '',
};

const trainingModuleSchema = new Schema(
  {
    title: { type: String, required: true },
    duration: { type: String, required: true },
    progress: { type: Number, default: 0 },
    status: { type: String, enum: ['Not Started', 'In Progress', 'Completed'], default: 'Not Started' },
  },
  { _id: false }
);

const assessmentTraitSchema = new Schema(
  {
    trait: { type: String, required: true },
    score: { type: String, required: true },
    desc: { type: String, required: true },
  },
  { _id: false }
);

const onboardingCandidateSchema = new Schema<IOnboardingCandidateDocument>(
  {
    candidateId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, index: true },
    email: { type: String, required: true },
    phone: { type: String },
    role: { type: String, required: true, index: true },
    department: { type: String, required: true, default: 'Engineering', index: true },
    startDate: { type: String, default: '' },
    status: {
      type: String,
      enum: [
        'Pending',
        'In Progress',
        'Offer Accepted',
        'Verification Pending',
        'Contract Signed',
        'Provisioning',
        'Ready to Join',
        'Completed',
      ],
      default: 'In Progress',
      index: true,
    },
    backgroundVerification: {
      legal: { type: Object, default: defaultVerificationItem },
      pcc: { type: Object, default: defaultVerificationItem },
      immigration: { type: Object, default: defaultVerificationItem },
      biometrics: { type: Object, default: defaultVerificationItem },
      credentials: { type: Object, default: defaultVerificationItem },
      digital: { type: Object, default: defaultVerificationItem },
      postHire: { type: Object, default: defaultVerificationItem },
    },
    assessments: {
      psychometric: {
        geniusScore: { type: Number, default: 0 },
        cognitiveSpeed: { type: String, default: '' },
        completionTime: { type: String, default: '' },
        status: { type: String, default: 'Pending' },
        traits: {
          type: [assessmentTraitSchema],
          default: [],
        },
      },
      language: { type: Object, default: { score: '', status: 'Pending', notes: '' } },
      performance: { type: Object, default: { score: '', status: 'Pending', notes: '' } },
      technical: { type: Object, default: { score: '', status: 'Pending', notes: '' } },
      at: { type: Object, default: { score: '', status: 'Pending', notes: '' } },
    },
    offer: {
      roleTitle: { type: String, default: '' },
      baseSalary: { type: String, default: '' },
      equity: { type: String, default: '' },
      bonus: { type: String, default: '' },
      signOnBonus: { type: String, default: '' },
      offerDate: { type: String, default: () => new Date().toISOString().split('T')[0] },
      acceptanceDate: { type: String },
      status: { type: String, enum: ['Draft', 'Sent', 'Offer Accepted', 'Declined'], default: 'Offer Accepted' },
    },
    documents: {
      contract: { type: Object, default: { status: 'Drafted', signedDate: '', docUrl: '' } },
      nda: { type: Object, default: { status: 'Drafted', signedDate: '', docUrl: '' } },
      custom: { type: Array, default: [] },
    },
    provisions: {
      laptop: { type: Object, default: { assigned: false, model: '', serialNo: '', status: 'Pending' } },
      workstation: { type: Object, default: { assigned: false, deskNo: '', location: '' } },
      simCard: { type: Object, default: { assigned: false, number: '' } },
      creditCard: { type: Object, default: { assigned: false, cardType: '' } },
      car: { type: Object, default: { assigned: false, vehicleNo: '' } },
      homeOffice: { type: Object, default: { assigned: false, allowance: 0 } },
    },
    buddyManager: {
      buddyName: { type: String, default: '' },
      buddyRole: { type: String, default: '' },
      managerName: { type: String, default: '' },
      managerRole: { type: String, default: '' },
      department: { type: String, default: '' },
      meetingScheduled: { type: Boolean, default: false },
    },
    training: {
      type: [trainingModuleSchema],
      default: [
        { title: 'Corporate Security & Compliance 2026', duration: '45 mins', progress: 100, status: 'Completed' },
        { title: 'Engineering Tech Stack & Architecture Overview', duration: '2 hours', progress: 65, status: 'In Progress' },
        { title: 'HR Policies & Culture Handbook', duration: '30 mins', progress: 100, status: 'Completed' },
        { title: 'Data Privacy & GDPR Standards', duration: '40 mins', progress: 0, status: 'Not Started' },
      ],
    },
    visa: {
      visaType: { type: String, default: 'H-1B Specialty Work Visa' },
      passportNo: { type: String, default: 'P8920114B' },
      expiryDate: { type: String, default: '2029-08-15' },
      country: { type: String, default: 'United States' },
      status: { type: String, enum: ['Applied', 'In Review', 'Approved', 'Issued', 'Not Required'], default: 'Approved' },
    },
    insurance: {
      provider: { type: String, default: 'BlueCross Comprehensive Global Health' },
      policyNumber: { type: String, default: 'POL-90281489' },
      coverageAmount: { type: String, default: '$1,000,000' },
      dependentsCount: { type: Number, default: 2 },
      status: { type: String, enum: ['Active', 'Pending Enrolment', 'Underwriting'], default: 'Active' },
    },
    miscellaneous: {
      association: { type: String, default: 'IEEE & ACM Professional Member' },
      corporateCard: { type: Boolean, default: true },
      specialRequests: { type: String, default: 'Ergonomic standing desk & dual 4K monitors' },
    },
  },
  { timestamps: true }
);

onboardingCandidateSchema.index({ status: 1, department: 1 });

export const OnboardingCandidateModel = model<IOnboardingCandidateDocument>('OnboardingCandidate', onboardingCandidateSchema);
