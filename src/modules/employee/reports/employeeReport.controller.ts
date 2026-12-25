import { Request, Response, NextFunction } from 'express';
import { employeeReportService, EmployeeReportService } from './employeeReport.service';
import { sendResponse } from '../../../common/utils/apiResponse';
import { z } from 'zod';

const headcountQuery = z.object({ department: z.string().trim().max(200).optional() });
const turnoverQuery = z.object({ year: z.coerce.number().int().min(1970).max(2100).optional() });
const customCriteria = z.object({
  fields: z.array(z.string().max(64)).max(50).optional(),
  department: z.string().trim().max(200).optional(),
  jobTitle: z.string().trim().max(200).optional(),
  employmentStatus: z.string().trim().max(200).optional(),
});

export class EmployeeReportController {
  constructor(private service: EmployeeReportService = employeeReportService) {}

  getHeadcountTurnover = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.getHeadcountTurnover();
      sendResponse({
        res,
        statusCode: 200,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  getDepartmentDistribution = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.getDepartmentDistribution();
      sendResponse({
        res,
        statusCode: 200,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  getPredictiveAnalytics = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.getPredictiveAnalytics();
      sendResponse({
        res,
        statusCode: 200,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  };

  getHeadcount = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { department } = headcountQuery.parse(req.query);
      sendResponse({ res, statusCode: 200, data: await this.service.getHeadcount(department || undefined) });
    } catch (err) {
      next(err);
    }
  };

  getTurnover = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { year } = turnoverQuery.parse(req.query);
      sendResponse({ res, statusCode: 200, data: await this.service.getTurnover(year) });
    } catch (err) {
      next(err);
    }
  };

  getOverview = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      sendResponse({ res, statusCode: 200, data: await this.service.getOverview() });
    } catch (err) {
      next(err);
    }
  };

  getCustomReport = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      sendResponse({ res, statusCode: 200, data: await this.service.getCustomReport(customCriteria.parse(req.body)) });
    } catch (err) {
      next(err);
    }
  };
}

export const employeeReportController = new EmployeeReportController();
