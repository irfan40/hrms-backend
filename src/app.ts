import express, { Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { config } from './common/config/env';
import { requestIdMiddleware } from './common/middlewares/requestId';
import { authMiddleware } from './common/middlewares/authMiddleware';
import { rejectOperatorInjection } from './common/middlewares/sanitize';
import { attributeActor } from './common/middlewares/actorAttribution';
import { errorHandler } from './common/middlewares/errorHandler';
import { notFoundHandler } from './common/middlewares/notFound';
import routes from './routes/index';

export const createApp = (): Express => {
  const app = express();

  app.disable('x-powered-by');
  // Plain string/array query values only: `?a[$ne]=x` cannot become an operator object.
  app.set('query parser', 'simple');
  if (config.TRUST_PROXY > 0) app.set('trust proxy', config.TRUST_PROXY);

  // CORS before helmet so preflight responses carry the CORS headers.
  // Only explicitly listed origins are allowed. '*' (allowed outside production only) disables
  // credentials, because reflecting any origin with credentials is unsafe.
  const origins = config.CORS_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean);
  const wildcard = origins.includes('*');
  app.use(
    cors({
      origin: wildcard ? '*' : origins,
      credentials: !wildcard,
      methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
      exposedHeaders: ['X-Request-Id', 'RateLimit-Limit', 'RateLimit-Remaining', 'RateLimit-Reset'],
      maxAge: 600,
    })
  );

  // This is a JSON API: the strictest content policy is appropriate.
  app.use(
    helmet({
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
      crossOriginResourcePolicy: { policy: 'same-site' },
    })
  );

  // Request parsing
  app.use(express.json({ limit: config.BODY_LIMIT }));
  app.use(express.urlencoded({ extended: false, limit: config.BODY_LIMIT }));
  app.use(rejectOperatorInjection);

  // Tracing & logging
  app.use(requestIdMiddleware);
  if (config.NODE_ENV !== 'test') {
    app.use(
      morgan(
        (tokens, req, res) =>
          JSON.stringify({
            ts: new Date().toISOString(),
            level: 'info',
            msg: 'http',
            method: tokens.method(req, res),
            path: (tokens.url(req, res) || '').split('?')[0],
            status: Number(tokens.status(req, res)),
            ms: Number(tokens['response-time'](req, res)),
            bytes: Number(tokens.res(req, res, 'content-length') || 0),
            requestId: (req as any).requestId,
            userId: (req as any).user?.id,
          })
      )
    );
  }

  // Coarse abuse protection for the whole API; login has a stricter limiter of its own.
  app.use(
    '/api',
    rateLimit({
      windowMs: 60 * 1000,
      max: config.NODE_ENV === 'test' ? 100000 : 600,
      standardHeaders: true,
      legacyHeaders: false,
      message: { success: false, error: { code: 'TOO_MANY_REQUESTS', message: 'Too many requests, slow down' } },
    })
  );

  // Every route except /health and the sign-in endpoints requires a valid access token.
  app.use(authMiddleware);
  // Actor names in request bodies (performedBy, approvedBy, ...) come from the session, not the client.
  app.use(attributeActor);

  app.use(routes);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};

export const app = createApp();
