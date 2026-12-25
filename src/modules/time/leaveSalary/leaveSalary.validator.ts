import { z } from 'zod';

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid MongoDB ObjectId');

export const createLeaveSalarySchema = z.object({
  employeeId: objectIdSchema,
  employeeName: z.string().optional(),
  department: z.string().optional(),
  leaveType: z.string().min(1, 'Leave type is required'),
  availableBalance: z.number().min(0).optional(),
  daysEncashing: z.number().min(1, 'Days to encash must be at least 1'),
  dailyRate: z.number().positive('Daily rate is required'),
  reason: z.string().optional(),
  status: z.enum(['Pending', 'Approved for Payroll', 'Disbursed', 'Rejected']).optional().default('Pending'),
});

export const updateLeaveSalaryStatusSchema = z.object({
  status: z.enum(['Pending', 'Approved for Payroll', 'Disbursed', 'Rejected']),
});
