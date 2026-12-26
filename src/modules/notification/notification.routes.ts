import { Router } from 'express';
import { notificationController } from './notification.controller';
import { sendRateLimiter } from '../../common/middlewares/rateLimiter';
import { requireRole } from '../../common/middlewares/authMiddleware';

const router = Router();

// Recipient management with channel validation
router.get('/recipients', requireRole('HR', 'Manager'), notificationController.getRecipients);

// In-app employee notifications
router.get('/my-notifications/unread-count', notificationController.getUnreadCount);
router.patch('/my-notifications/read-all', notificationController.markAllRead);
router.patch('/my-notifications/:id/read', notificationController.markRead);
router.get('/my-notifications', notificationController.getMyNotifications);

// Notification draft & send endpoints: HR authors and dispatches, managers may view.
const canView = requireRole('HR', 'Manager');
const canManage = requireRole('HR');

router
  .route('/')
  .post(canManage, notificationController.createNotification)
  .get(canView, notificationController.getNotifications);

router
  .route('/:id/send')
  .post(canManage, sendRateLimiter, notificationController.sendNotification);

router
  .route('/:id/retry')
  .post(canManage, sendRateLimiter, notificationController.retryNotification);

// By ID routes
router
  .route('/:id')
  .get(canView, notificationController.getNotificationById)
  .patch(canManage, notificationController.updateNotification)
  .delete(canManage, notificationController.deleteNotification);

export default router;
