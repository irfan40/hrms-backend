import { AppError } from '../../common/errors/AppError';
import { Request, Response, NextFunction } from 'express';
import { dashboardService, DashboardService } from './dashboard.service';
import {
  dashboardQuerySchema,
  recentActivityQuerySchema,
  buzzQuerySchema,
  createBuzzPostSchema,
  updateBuzzPostSchema,
  clockInSchema,
  clockOutSchema,
} from './dashboard.validator';
import { sendResponse } from '../../common/utils/apiResponse';

/**
 * Personal dashboard widgets describe the signed-in user. HR and Admin may look at another
 * employee by passing employeeId; everyone else always sees their own linked employee record.
 */
/** Payroll figures are restricted to HR (and Admin), as on GET /dashboard/payroll. */
const canSeePayroll = (req: Request): boolean => req.user?.role === 'Admin' || req.user?.role === 'HR';

const scopeFilter = <T extends { employeeId?: string }>(req: Request, filter: T): T & { userName?: string } => {
  const role = req.user?.role;
  const canViewOthers = role === 'Admin' || role === 'HR';
  const employeeId = canViewOthers && filter.employeeId ? filter.employeeId : req.user?.employeeId;
  return { ...filter, employeeId, userName: req.user?.name };
};

/**
 * Clocking in/out is for the signed-in employee at the current time. HR and Admin may record
 * a punch for another employee or at a specific time (corrections).
 */
const scopePunch = <T extends { employeeId?: string; time?: string; date?: string }>(req: Request, dto: T): T => {
  const role = req.user?.role;
  if (role === 'Admin' || role === 'HR') return { ...dto, employeeId: dto.employeeId || req.user?.employeeId };
  if (!req.user?.employeeId) throw AppError.badRequest('Your account is not linked to an employee record');
  return { ...dto, employeeId: req.user.employeeId, time: undefined, date: undefined };
};

export class DashboardController {
  private service: DashboardService;

  constructor(service = dashboardService) {
    this.service = service;
  }

  // GET /api/v1/dashboard or /api/v1/dashboard/overview
  getDashboardOverview = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const filter = scopeFilter(req, dashboardQuerySchema.parse(req.query));
      const overview = await this.service.getDashboardOverview(filter);
      const data = canSeePayroll(req) ? overview : { ...overview, payroll: null };
      sendResponse({
        res,
        statusCode: 200,
        message: 'Dashboard overview data retrieved successfully',
        data,
      });
    } catch (error) {
      next(error);
    }
  };

  // GET /api/v1/dashboard/summary
  getSummaryMetrics = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const filter = scopeFilter(req, dashboardQuerySchema.parse(req.query));
      const summary = await this.service.getSummaryMetrics(filter);
      const data = canSeePayroll(req) ? summary : { ...summary, monthlyPayrollTotal: null };
      sendResponse({
        res,
        statusCode: 200,
        message: 'Dashboard summary metrics retrieved successfully',
        data,
      });
    } catch (error) {
      next(error);
    }
  };

  // GET /api/v1/dashboard/time-at-work
  getTimeAtWork = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const filter = scopeFilter(req, dashboardQuerySchema.parse(req.query));
      const data = await this.service.getTimeAtWork(filter);
      sendResponse({
        res,
        statusCode: 200,
        message: 'Time at work metrics retrieved successfully',
        data,
      });
    } catch (error) {
      next(error);
    }
  };

  // GET /api/v1/dashboard/workforce
  getWorkforceMetrics = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const filter = scopeFilter(req, dashboardQuerySchema.parse(req.query));
      const data = await this.service.getWorkforceMetrics(filter);
      sendResponse({
        res,
        statusCode: 200,
        message: 'Workforce metrics retrieved successfully',
        data,
      });
    } catch (error) {
      next(error);
    }
  };

  // GET /api/v1/dashboard/attendance
  getAttendanceMetrics = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const filter = scopeFilter(req, dashboardQuerySchema.parse(req.query));
      const data = await this.service.getAttendanceLeaveMetrics(filter);
      sendResponse({
        res,
        statusCode: 200,
        message: 'Attendance and leave metrics retrieved successfully',
        data,
      });
    } catch (error) {
      next(error);
    }
  };

  // GET /api/v1/dashboard/payroll
  getPayrollMetrics = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const filter = scopeFilter(req, dashboardQuerySchema.parse(req.query));
      const data = await this.service.getPayrollMetrics(filter);
      sendResponse({
        res,
        statusCode: 200,
        message: 'Payroll metrics retrieved successfully',
        data,
      });
    } catch (error) {
      next(error);
    }
  };

  // GET /api/v1/dashboard/recruitment
  getRecruitmentMetrics = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const filter = scopeFilter(req, dashboardQuerySchema.parse(req.query));
      const data = await this.service.getRecruitmentOnboardingMetrics(filter);
      sendResponse({
        res,
        statusCode: 200,
        message: 'Recruitment and onboarding metrics retrieved successfully',
        data,
      });
    } catch (error) {
      next(error);
    }
  };

  // GET /api/v1/dashboard/performance
  getPerformanceMetrics = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const filter = scopeFilter(req, dashboardQuerySchema.parse(req.query));
      const data = await this.service.getPerformanceMetrics(filter);
      sendResponse({
        res,
        statusCode: 200,
        message: 'Performance metrics retrieved successfully',
        data,
      });
    } catch (error) {
      next(error);
    }
  };

  // GET /api/v1/dashboard/actions
  getMyActions = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const filter = scopeFilter(req, dashboardQuerySchema.parse(req.query));
      const data = await this.service.getMyActions(filter);
      sendResponse({
        res,
        statusCode: 200,
        message: 'Pending actions retrieved successfully',
        data,
      });
    } catch (error) {
      next(error);
    }
  };

  // GET /api/v1/dashboard/buzz
  getBuzzPosts = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = buzzQuerySchema.parse(req.query);
      const data = await this.service.getBuzzPosts(parsed.limit);
      sendResponse({
        res,
        statusCode: 200,
        message: 'Buzz posts retrieved successfully',
        data,
      });
    } catch (error) {
      next(error);
    }
  };

  // GET /api/v1/dashboard/activities or /api/v1/dashboard/recent-activity
  getRecentActivities = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = recentActivityQuerySchema.parse(req.query);
      const data = await this.service.getRecentActivities(parsed.limit, parsed.type);
      sendResponse({
        res,
        statusCode: 200,
        message: 'Recent activities retrieved successfully',
        data,
      });
    } catch (error) {
      next(error);
    }
  };

  // POST /api/v1/dashboard/time-at-work/clock-in
  clockIn = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.service.clockIn(scopePunch(req, clockInSchema.parse(req.body)));
      sendResponse({
        res,
        statusCode: 200,
        message: 'Clocked in successfully',
        data,
      });
    } catch (error) {
      next(error);
    }
  };

  // POST /api/v1/dashboard/time-at-work/clock-out
  clockOut = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.service.clockOut(scopePunch(req, clockOutSchema.parse(req.body)));
      sendResponse({
        res,
        statusCode: 200,
        message: 'Clocked out successfully',
        data,
      });
    } catch (error) {
      next(error);
    }
  };

  // GET /api/v1/dashboard/employee-distribution/sub-unit
  getSubUnitDistribution = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const filter = scopeFilter(req, dashboardQuerySchema.parse(req.query));
      const data = await this.service.getSubUnitDistribution(filter);
      sendResponse({
        res,
        statusCode: 200,
        message: 'Sub unit distribution retrieved successfully',
        data,
      });
    } catch (error) {
      next(error);
    }
  };

  // GET /api/v1/dashboard/employee-distribution/location
  getLocationDistribution = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const filter = scopeFilter(req, dashboardQuerySchema.parse(req.query));
      const data = await this.service.getLocationDistribution(filter);
      sendResponse({
        res,
        statusCode: 200,
        message: 'Location distribution retrieved successfully',
        data,
      });
    } catch (error) {
      next(error);
    }
  };

  // GET /api/v1/dashboard/employees-on-leave
  getEmployeesOnLeave = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const filter = scopeFilter(req, dashboardQuerySchema.parse(req.query));
      const data = await this.service.getEmployeesOnLeave(filter);
      sendResponse({
        res,
        statusCode: 200,
        message: 'Employees on leave retrieved successfully',
        data,
      });
    } catch (error) {
      next(error);
    }
  };

  // POST /api/v1/dashboard/buzz
  createBuzzPost = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = createBuzzPostSchema.parse(req.body);
      // The author is always the signed-in user, never a value from the request body.
      const data = await this.service.createBuzzPost({
        ...parsed,
        author: req.user?.name || req.user?.username || 'User',
        authorId: req.user?.id,
      });
      sendResponse({
        res,
        statusCode: 201,
        message: 'Buzz post created successfully',
        data,
      });
    } catch (error) {
      next(error);
    }
  };

  // PATCH /api/v1/dashboard/buzz/:id
  updateBuzzPost = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = updateBuzzPostSchema.parse(req.body);
      const data = await this.service.updateBuzzPost(String(req.params.id), parsed);
      if (!data) {
        sendResponse({
          res,
          statusCode: 404,
          message: 'Buzz post not found',
        });
        return;
      }
      sendResponse({
        res,
        statusCode: 200,
        message: 'Buzz post updated successfully',
        data,
      });
    } catch (error) {
      next(error);
    }
  };

  // DELETE /api/v1/dashboard/buzz/:id
  deleteBuzzPost = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const deleted = await this.service.deleteBuzzPost(String(req.params.id));
      if (!deleted) {
        sendResponse({
          res,
          statusCode: 404,
          message: 'Buzz post not found',
        });
        return;
      }
      sendResponse({
        res,
        statusCode: 200,
        message: 'Buzz post deleted successfully',
      });
    } catch (error) {
      next(error);
    }
  };
}

export const dashboardController = new DashboardController();
