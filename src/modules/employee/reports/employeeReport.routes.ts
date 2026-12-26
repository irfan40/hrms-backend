import { Router } from 'express';
import { employeeReportController } from './employeeReport.controller';

const router = Router();

router
  .route('/headcount-turnover')
  .get(employeeReportController.getHeadcountTurnover);

router
  .route('/department-distribution')
  .get(employeeReportController.getDepartmentDistribution);

router
  .route('/predictive-analytics')
  .get(employeeReportController.getPredictiveAnalytics);

router.get('/overview', employeeReportController.getOverview);
router.get('/headcount', employeeReportController.getHeadcount);
router.get('/turnover', employeeReportController.getTurnover);
// Read-only query; POST only because the criteria are a JSON body.
router.post('/custom', employeeReportController.getCustomReport);

export default router;
