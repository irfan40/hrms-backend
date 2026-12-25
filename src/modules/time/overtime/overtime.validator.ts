import { z } from 'zod';

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid MongoDB ObjectId');

export const createOvertimeSchema = z.object({
  employeeId: objectIdSchema,
  employeeName: z.string().optional(),
  department: z.string().optional(),
  date: z.string().min(1, 'Date is required'),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  hours: z.number().min(0.5).max(24),
  multiplier: z.string().regex(/\d+(\.\d+)?x/i, 'Multiplier must look like 1.5x'),
  hourlyRate: z.number().positive('Hourly rate is required'),
  reason: z.string().optional(),
  status: z.enum(['Pending', 'Pending Approval', 'Approved', 'Rejected']).optional().default('Pending'),
});

export const updateOvertimeStatusSchema = z.object({
  status: z.enum(['Pending', 'Pending Approval', 'Approved', 'Rejected']),
  approverName: z.string().optional(),
  comments: z.string().optional(),
});
