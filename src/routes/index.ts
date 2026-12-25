import { Router } from 'express';
import notificationRoutes from '../modules/notification/notification.routes';
import healthRoutes from '../common/routes/health.routes';
import adminRoutes from '../modules/admin/admin.routes';
import employeeRoutes from '../modules/employee/employee.routes';
import leaveRoutes from '../modules/employee/leave/leave.routes';
import employeeRequestRoutes from '../modules/employee/requests/request.routes';
import employeeDocumentRoutes from '../modules/employee/documents/document.routes';
import hrLetterRoutes from '../modules/employee/hrLetters/hrLetter.routes';
import projectRoutes from '../modules/employee/projects/project.routes';
import legalRoutes from '../modules/employee/legal/legal.routes';
import employeeConfigRoutes from '../modules/employee/config/employeeConfig.routes';
import massMessageRoutes from '../modules/employee/massMessage/massMessage.routes';
import performanceRoutes from '../modules/employee/performance/performance.routes';
import { performanceMasterRoutes } from '../modules/performance/performance.routes';
import performanceAppraisalRoutes from '../modules/performance/performanceAppraisal.routes';
import employeeReportRoutes from '../modules/employee/reports/employeeReport.routes';

import recruitmentRoutes from '../modules/recruitment/recruitment.routes';
import timeRoutes from '../modules/time/time.routes';
import calendarRoutes from '../modules/calendar/calendar.routes';
import notesRoutes from '../modules/notes/notes.routes';
import tasksRoutes from '../modules/tasks/tasks.routes';
import { payrollRoutes } from '../modules/payroll/payroll.routes';
import { onboardingRoutes } from '../modules/onboarding/onboarding.routes';
import { offboardingRoutes } from '../modules/offboarding/offboarding.routes';
import { eventRoutes } from '../modules/events/event.routes';
import employeeAppRoutes from '../modules/employeeApp/employeeApp.routes';
import wellnessRoutes from '../modules/wellness/wellness.routes';
import analyticsRoutes, { reportsRouter } from '../modules/analytics/analytics.routes';
import supportRoutes from '../modules/support/support.routes';
import maintenanceRoutes from '../modules/maintenance/maintenance.routes';
import associationRoutes from '../modules/association/association.routes';
import aiRoutes from '../modules/ai/ai.routes';
import dashboardRoutes from '../modules/dashboard/dashboard.routes';
import profileRoutes from '../modules/profile/profile.routes';

import authRoutes from '../modules/auth/auth.routes';
import auditRoutes from '../common/audit/audit.routes';
import { requireRole, routePolicy } from '../common/middlewares/authMiddleware';
import { auditMutations } from '../common/audit/audit.service';
import { Role } from '../common/auth/token';

const router = Router();

// Role groups. Admin passes every policy implicitly.
const HR: Role[] = ['HR'];
const HR_MGR: Role[] = ['HR', 'Manager'];
const EVERYONE: Role[] = ['HR', 'Manager', 'ESS'];

/**
 * read: roles allowed GET/HEAD; write: roles allowed every method.
 * Modules that do not yet scope records to the signed-in employee are closed to ESS.
 */
const mount = (paths: string[], policy: { read: Role[]; write: Role[] }, handler: Router, entity: string) => {
  for (const p of paths) router.use(p, routePolicy(policy), auditMutations(entity), handler);
};

// Public: health. Authentication endpoints (login is public, the rest need a session).
router.use('/', healthRoutes);
router.use('/api/v1/auth', authRoutes);
router.use('/api/v1/profile', profileRoutes);

// Administration: user accounts, audit log and data purge are Admin-only.
router.use('/api/v1/admin/users', requireRole(), auditMutations('user'));
router.use('/api/v1/admin/audit-logs', requireRole(), auditRoutes);
router.use('/api/v1/admin/purge-admin-data', requireRole());
// System configuration holds mail, LDAP and OAuth credentials: Admin-only, reads included.
router.use('/api/v1/admin/configuration', requireRole());
mount(['/api/v1/admin'], { read: EVERYONE, write: HR }, adminRoutes, 'admin');

mount(['/api/v1/dashboard', '/api/v1/dashboards'], { read: EVERYONE, write: EVERYONE }, dashboardRoutes, 'dashboard'); // per-route guards inside
// Everyone reaches their own inbox (/my-notifications); the router guards the HR-only endpoints.
mount(['/api/v1/notifications'], { read: EVERYONE, write: EVERYONE }, notificationRoutes, 'notification');

// Employee records and related HR data
mount(['/api/v1/employees/config', '/api/v1/employee-config'], { read: HR_MGR, write: HR }, employeeConfigRoutes, 'employee_config');
mount(['/api/v1/employees/reports', '/api/v1/employee-reports'], { read: HR_MGR, write: HR }, employeeReportRoutes, 'employee_report');
mount(['/api/v1/employees'], { read: HR_MGR, write: HR }, employeeRoutes, 'employee');
// Leave scopes ESS users to their own records inside the module.
mount(['/api/v1/leave'], { read: EVERYONE, write: EVERYONE }, leaveRoutes, 'leave');
mount(['/api/v1/employee-requests'], { read: HR_MGR, write: HR }, employeeRequestRoutes, 'employee_request');
mount(['/api/v1/employee-documents'], { read: HR_MGR, write: HR }, employeeDocumentRoutes, 'employee_document');
mount(['/api/v1/hr-letters'], { read: HR_MGR, write: HR }, hrLetterRoutes, 'hr_letter');
mount(['/api/v1/projects'], { read: EVERYONE, write: HR_MGR }, projectRoutes, 'project');
mount(['/api/v1/legal'], { read: HR, write: HR }, legalRoutes, 'legal');
mount(['/api/v1/mass-messages'], { read: HR_MGR, write: HR }, massMessageRoutes, 'mass_message');
mount(['/api/v1/performance-appraisal', '/api/v1/performance-appraisals'], { read: HR_MGR, write: HR_MGR }, performanceAppraisalRoutes, 'performance');
mount(['/api/v1/performance'], { read: HR_MGR, write: HR_MGR }, performanceMasterRoutes, 'performance');

// Talent lifecycle
mount(['/api/v1/recruitment'], { read: HR_MGR, write: HR }, recruitmentRoutes, 'recruitment');
mount(['/api/v1/onboarding'], { read: HR_MGR, write: HR }, onboardingRoutes, 'onboarding');
mount(['/api/v1/offboarding'], { read: HR_MGR, write: HR }, offboardingRoutes, 'offboarding');

// Time, payroll and benefits
mount(['/api/v1/time'], { read: HR_MGR, write: HR_MGR }, timeRoutes, 'time');
mount(['/api/v1/payroll'], { read: HR, write: HR }, payrollRoutes, 'payroll');
mount(['/api/v1/wellness'], { read: EVERYONE, write: HR }, wellnessRoutes, 'wellness');

// Collaboration
mount(['/api/v1/events'], { read: EVERYONE, write: HR }, eventRoutes, 'event');
mount(['/api/v1/calendar'], { read: EVERYONE, write: HR_MGR }, calendarRoutes, 'calendar');
mount(['/api/v1/notes'], { read: HR_MGR, write: HR_MGR }, notesRoutes, 'note');
mount(['/api/v1/tasks'], { read: HR_MGR, write: HR_MGR }, tasksRoutes, 'task');
mount(['/api/v1/employee-app'], { read: HR, write: HR }, employeeAppRoutes, 'employee_app');

// Analytics and reporting
mount(['/api/v1/analytics', '/api/v1/reporting'], { read: HR_MGR, write: HR }, analyticsRoutes, 'analytics');
mount(['/api/v1/reports'], { read: HR_MGR, write: HR }, reportsRouter, 'report');

// Support desk and associations
mount(['/api/v1/support', '/api/v1/miscellaneous-requests', '/api/v1/support-requests'], { read: HR_MGR, write: HR }, supportRoutes, 'support');
mount(['/api/v1/maintenance'], { read: HR_MGR, write: HR }, maintenanceRoutes, 'maintenance');
mount(['/api/v1/association', '/api/v1/associations'], { read: HR_MGR, write: HR }, associationRoutes, 'association');

// AI: every signed-in user; sensitive AI routes add their own role guards and per-user isolation.
mount(['/api/v1/ai', '/api/v1/huremaso-ai'], { read: EVERYONE, write: EVERYONE }, aiRoutes, 'ai');

export default router;
