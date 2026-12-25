import { Router } from 'express';
import { employeeRequestController } from './request.controller';

const router = Router();

router
  .route('/')
  .post(employeeRequestController.createRequest)
  .get(employeeRequestController.getRequests);

router.get('/stats/summary', employeeRequestController.getSummaryStats);

router
  .route('/:id')
  .get(employeeRequestController.getRequestById)
  .put(employeeRequestController.updateRequest)
  .delete(employeeRequestController.deleteRequest);

router
  .route('/:id/status')
  .patch(employeeRequestController.updateStatus);

export default router;
