import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { EmployeeModel } from './employee.model';
import type { IEmployee } from './employee.types';
import { AppError } from '../../common/errors/AppError';
import { escapeRegex } from '../../common/utils/regex';

/**
 * The signed-in user's own employee record, for every role.
 * Employees may change their personal details; job, department, email and
 * employment fields stay with HR (PATCH /employees/:id).
 */

const text = (max = 100) => z.string().trim().max(max).optional();

export const selfUpdateSchema = z
  .object({
    firstName: z.string().trim().min(1, 'First name is required').max(100).optional(),
    middleName: text(),
    lastName: z.string().trim().min(1, 'Last name is required').max(100).optional(),
    phone: text(40),
    otherId: text(),
    licenseNumber: text(),
    licenseExpiry: text(20),
    nationality: text(),
    maritalStatus: text(40),
    dob: text(20),
    gender: text(40),
    bloodType: text(10),
    customField: text(200),
  })
  .strict();

async function findOwnRecord(req: Request): Promise<IEmployee | null> {
  const user = req.user;
  if (!user) throw AppError.unauthorized('Sign in first');
  const linked = user.employeeId?.trim();
  if (linked) {
    const byLink = mongoose.Types.ObjectId.isValid(linked)
      ? await EmployeeModel.findById(linked)
      : await EmployeeModel.findOne({ employeeId: linked });
    if (byLink) return byLink;
  }
  const email = user.email?.trim();
  if (email) {
    return EmployeeModel.findOne({ email: { $regex: `^${escapeRegex(email)}$`, $options: 'i' } });
  }
  return null;
}

export const employeeSelfController = {
  async get(req: Request, res: Response, next: NextFunction) {
    try {
      // An account without an employee record is normal (e.g. the bootstrap admin): data is null.
      const employee = await findOwnRecord(req);
      res.status(200).json({ success: true, data: employee });
    } catch (err) {
      next(err);
    }
  },

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      // performedBy is stamped onto every body by the audit middleware, not sent by the user.
      const { performedBy: _performedBy, ...body } = (req.body || {}) as Record<string, unknown>;
      const updates = selfUpdateSchema.parse(body);
      const employee = await findOwnRecord(req);
      if (!employee) throw AppError.notFound('Your account is not linked to an employee record');
      Object.assign(employee, updates);
      if (updates.firstName !== undefined || updates.middleName !== undefined || updates.lastName !== undefined) {
        employee.name = [employee.firstName, employee.middleName, employee.lastName]
          .map((s) => (s || '').trim())
          .filter(Boolean)
          .join(' ');
      }
      await employee.save();
      res.status(200).json({ success: true, data: employee });
    } catch (err) {
      next(err);
    }
  },
};
