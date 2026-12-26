import { Router } from 'express';
import { leaveController } from './leave.controller';
import { requireRole } from '../../../common/middlewares/authMiddleware';

// Everyone may request leave, see their own requests and balances, and cancel their own
// pending leave (enforced in the service). Approvals need an approver role; configuration,
// assignment and entitlements need HR.

const router = Router();

// Requests
router
  .route('/requests')
  .post(leaveController.createRequest)
  .get(leaveController.getRequests);

router
  .route('/requests/:id/status')
  .patch(leaveController.updateRequestStatus);

router
  .route('/assign')
  .post(requireRole('HR'), leaveController.assignLeave);

// Balances
router
  .route('/balances')
  .get(leaveController.getBalances);

// Entitlements
router
  .route('/entitlements')
  .post(requireRole('HR'), leaveController.addEntitlement)
  .get(requireRole('HR', 'Manager'), leaveController.getEntitlements);

// Reports
router
  .route('/reports/usage')
  .get(requireRole('HR', 'Manager'), leaveController.getLeaveUsageReport);

// Configuration - Period
router
  .route('/config/period')
  .get(leaveController.getLeavePeriod)
  .post(requireRole('HR'), leaveController.saveLeavePeriod)
  .put(requireRole('HR'), leaveController.saveLeavePeriod);

router
  .route('/period')
  .get(leaveController.getLeavePeriod)
  .post(requireRole('HR'), leaveController.saveLeavePeriod)
  .put(requireRole('HR'), leaveController.saveLeavePeriod);

// Configuration - Leave Types
router
  .route('/config/types')
  .get(leaveController.getLeaveTypes)
  .post(requireRole('HR'), leaveController.createLeaveType);

router
  .route('/types')
  .get(leaveController.getLeaveTypes)
  .post(requireRole('HR'), leaveController.createLeaveType);

router
  .route('/config/types/:id')
  .put(requireRole('HR'), leaveController.updateLeaveType)
  .delete(requireRole('HR'), leaveController.deleteLeaveType);

router
  .route('/types/:id')
  .put(requireRole('HR'), leaveController.updateLeaveType)
  .delete(requireRole('HR'), leaveController.deleteLeaveType);

// Configuration - Work Week
router
  .route('/config/work-week')
  .get(leaveController.getWorkWeek)
  .post(requireRole('HR'), leaveController.saveWorkWeek)
  .put(requireRole('HR'), leaveController.saveWorkWeek);

router
  .route('/work-week')
  .get(leaveController.getWorkWeek)
  .post(requireRole('HR'), leaveController.saveWorkWeek)
  .put(requireRole('HR'), leaveController.saveWorkWeek);

// Holidays
router
  .route('/holidays')
  .get(leaveController.getHolidays)
  .post(requireRole('HR'), leaveController.createHoliday);

router
  .route('/config/holidays')
  .get(leaveController.getHolidays)
  .post(requireRole('HR'), leaveController.createHoliday);

router
  .route('/holidays/:id')
  .put(requireRole('HR'), leaveController.updateHoliday)
  .delete(requireRole('HR'), leaveController.deleteHoliday);

router
  .route('/config/holidays/:id')
  .put(requireRole('HR'), leaveController.updateHoliday)
  .delete(requireRole('HR'), leaveController.deleteHoliday);

export default router;
