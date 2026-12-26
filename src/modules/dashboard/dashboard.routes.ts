import { Router } from 'express';
import { requireRole } from '../../common/middlewares/authMiddleware';
import { dashboardController } from './dashboard.controller';

// Personal widgets (time at work, clock in/out) and the company feed are open to every
// signed-in user; organisation-wide figures need HR or Manager, payroll needs HR.
const router = Router();

// 1. Full Dashboard Overview
router.get('/', requireRole('HR', 'Manager'), dashboardController.getDashboardOverview);
router.get('/overview', requireRole('HR', 'Manager'), dashboardController.getDashboardOverview);

// 2. High-level Summary Metrics
router.get('/summary', requireRole('HR', 'Manager'), dashboardController.getSummaryMetrics);

// 3. Time at Work / Punch & Weekly Hours
router.get('/time-at-work', dashboardController.getTimeAtWork);
router.post('/time-at-work/clock-in', dashboardController.clockIn);
router.post('/time-at-work/clock-out', dashboardController.clockOut);

// 4. Workforce & Employee Statistics
router.get('/workforce', requireRole('HR', 'Manager'), dashboardController.getWorkforceMetrics);
router.get('/employee-distribution/sub-unit', requireRole('HR', 'Manager'), dashboardController.getSubUnitDistribution);
router.get('/employee-distribution/location', requireRole('HR', 'Manager'), dashboardController.getLocationDistribution);

// 5. Attendance & Leave Summary
router.get('/attendance', requireRole('HR', 'Manager'), dashboardController.getAttendanceMetrics);
router.get('/employees-on-leave', requireRole('HR', 'Manager'), dashboardController.getEmployeesOnLeave);

// 6. Payroll Summary
router.get('/payroll', requireRole('HR'), dashboardController.getPayrollMetrics);

// 7. Recruitment & Onboarding Metrics
router.get('/recruitment', requireRole('HR', 'Manager'), dashboardController.getRecruitmentMetrics);

// 8. Performance Insights
router.get('/performance', requireRole('HR', 'Manager'), dashboardController.getPerformanceMetrics);

// 9. My Actions / Pending Tasks
router.get('/actions', requireRole('HR', 'Manager'), dashboardController.getMyActions);
router.get('/my-actions', requireRole('HR', 'Manager'), dashboardController.getMyActions);

// 10. Buzz Latest Posts & Announcements
router.get('/buzz', dashboardController.getBuzzPosts);
router.post('/buzz', dashboardController.createBuzzPost);
router.patch('/buzz/:id', requireRole('HR'), dashboardController.updateBuzzPost);
router.delete('/buzz/:id', requireRole('HR'), dashboardController.deleteBuzzPost);

// 11. Recent Activity Feed
router.get('/activities', requireRole('HR', 'Manager'), dashboardController.getRecentActivities);
router.get('/recent-activity', requireRole('HR', 'Manager'), dashboardController.getRecentActivities);

export default router;
