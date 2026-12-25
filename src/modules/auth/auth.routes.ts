import { Router, Request, Response, NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { authService } from './auth.service';
import { sendResponse } from '../../common/utils/apiResponse';
import { passwordSchema } from '../../common/auth/password';
import { actorFrom } from '../../common/audit/audit.service';
import { config } from '../../common/config/env';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: config.NODE_ENV === 'test' ? 1000 : 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { code: 'TOO_MANY_REQUESTS', message: 'Too many sign-in attempts. Try again later.' } },
});

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required').max(254),
  password: z.string().min(1, 'Password is required').max(128),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordSchema,
});

const letgetinSchema = z.object({ token: z.string().min(1).max(4096) });

const wrap =
  (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) =>
    fn(req, res).catch(next);

router.post(
  '/login',
  loginLimiter,
  wrap(async (req, res) => {
    const { username, password } = loginSchema.parse(req.body);
    const result = await authService.login(username, password, { ip: req.ip, requestId: req.requestId });
    sendResponse({ res, statusCode: 200, message: 'Signed in', data: result });
  })
);

router.post(
  '/letgetin',
  loginLimiter,
  wrap(async (req, res) => {
    const { token } = letgetinSchema.parse(req.body);
    const result = await authService.exchangeLetGetInToken(token);
    sendResponse({ res, statusCode: 200, message: 'Signed in with LetGetIn', data: result });
  })
);

router.get(
  '/me',
  wrap(async (req, res) => {
    const user = await authService.me(req.user!.id);
    sendResponse({ res, statusCode: 200, data: user });
  })
);

router.post(
  '/logout',
  wrap(async (req, res) => {
    await authService.logout(req.user?.tokenId, req.user?.tokenExp, actorFrom(req));
    sendResponse({ res, statusCode: 200, message: 'Signed out' });
  })
);

router.post(
  '/password',
  loginLimiter,
  wrap(async (req, res) => {
    const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
    const result = await authService.changeOwnPassword(req.user!.id, currentPassword, newPassword);
    sendResponse({ res, statusCode: 200, message: 'Password changed. Other sessions were signed out.', data: result });
  })
);

export default router;
