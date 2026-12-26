import mongoose, { Schema, model } from 'mongoose';
import { IPayrollRecordDocument } from '../payroll.types';

// Defaults never invent pay: amounts start at 0, and the date/period default to today.
const today = () => new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
const currentPeriod = () => new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

const payrollRecordSchema = new Schema<IPayrollRecordDocument>(
  {
    employeeName: { type: String, required: true, trim: true, index: true },
    employeeId: { type: String, trim: true, index: true },
    department: { type: String, required: true, trim: true },
    designation: { type: String, default: '', trim: true },
    date: { type: String, required: true, default: today },
    period: { type: String, default: currentPeriod, index: true },
    basicSalary: { type: Number, default: 0 },
    allowances: { type: Number, default: 0 },
    bonuses: { type: Number, default: 0 },
    incentives: { type: Number, default: 0 },
    grossSalary: { type: Number, default: 0 },
    taxDeductions: { type: Number, default: 0 },
    epfDeduction: { type: Number, default: 0 },
    esiDeduction: { type: Number, default: 0 },
    advanceDeduction: { type: Number, default: 0 },
    otherDeductions: { type: Number, default: 0 },
    totalDeductions: { type: Number, default: 0 },
    netSalary: { type: Number, default: 0 },
    amount: { type: Number, required: true, default: 0, min: 0 },
    paidAmount: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ['Paid', 'Pending', 'Processing', 'Failed'],
      default: 'Pending',
      index: true,
    },
    category: {
      type: String,
      enum: ['statement', 'upcoming', 'slips', 'pay-on-request', 'advance-payments'],
      default: 'statement',
      index: true,
    },
    paymentMethod: { type: String, default: 'Bank Transfer' },
    paidAt: { type: String },
    transactionRef: { type: String },
    notes: { type: String },
    slipsGenerated: { type: Boolean, default: false },
    slipUrl: { type: String },
    slipPublishedDate: { type: String },
    advanceDetails: {
      totalAdvanceAmount: { type: Number },
      installmentAmount: { type: Number },
      remainingBalance: { type: Number },
      repaymentSchedule: { type: String },
      installmentsRemaining: { type: Number },
      reason: { type: String },
    },
    payOnRequestDetails: {
      requestedAmount: { type: Number },
      reason: { type: String },
      description: { type: String },
      supportingDoc: { type: String },
      approvedBy: { type: String },
      approvalRemarks: { type: String },
    },
  },
  {
    timestamps: true,
  }
);

payrollRecordSchema.index({ category: 1, status: 1 });
payrollRecordSchema.index({ period: 1, department: 1 });

export const PayrollRecordModel =
  (mongoose.models.PayrollRecord as mongoose.Model<IPayrollRecordDocument>) ||
  model<IPayrollRecordDocument>('PayrollRecord', payrollRecordSchema);
