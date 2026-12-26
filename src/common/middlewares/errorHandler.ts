import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../errors/AppError';
import { config } from '../config/env';
import { logger } from '../utils/logger';

const defaultCode = (status: number): string => {
  switch (status) {
    case 400: return 'VALIDATION_ERROR';
    case 401: return 'UNAUTHORIZED';
    case 403: return 'FORBIDDEN';
    case 404: return 'NOT_FOUND';
    case 409: return 'CONFLICT';
    case 413: return 'PAYLOAD_TOO_LARGE';
    case 423: return 'LOCKED';
    case 429: return 'TOO_MANY_REQUESTS';
    default: return status >= 500 ? 'SERVER_ERROR' : 'REQUEST_ERROR';
  }
};

export const errorHandler = (
  err: any,
  req: Request,
  res: Response,
  _next: NextFunction
): Response => {
  let statusCode: number = err.statusCode || err.status || 500;
  let message: string = err.message || 'Internal Server Error';
  let errors: any = undefined;

  if (err instanceof ZodError) {
    statusCode = 400;
    message = 'Validation failed';
    errors = err.issues.map((e) => ({ field: e.path.join('.'), message: e.message }));
  } else if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid format for field '${err.path}'`;
  } else if (err.name === 'ValidationError') {
    statusCode = 400;
    message = err.message;
  } else if (err.code === 11000) {
    statusCode = 409;
    const field = Object.keys(err.keyValue || err.keyPattern || {})[0];
    message = field ? `A record with this ${field} already exists` : 'Duplicate record';
  } else if (err.type === 'entity.too.large') {
    statusCode = 413;
    message = 'Request body is too large';
  } else if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Malformed JSON body';
  }

  const isOperational = err instanceof AppError ? err.isOperational : statusCode < 500;
  if (statusCode >= 500) {
    logger.error('request_failed', { requestId: req.requestId, path: req.originalUrl.split('?')[0], method: req.method, error: err });
    // Do not leak internal error text (driver messages, stack details) to clients.
    if (!isOperational || !(err instanceof AppError)) message = 'Internal Server Error';
  }

  const code = typeof err.code === 'string' ? err.code : defaultCode(statusCode);

  return res.status(statusCode).json({
    success: false,
    message,
    error: {
      code,
      message,
      ...(errors && { details: errors }),
      ...(config.NODE_ENV === 'development' && statusCode >= 500 && { stack: err.stack }),
    },
    requestId: req.requestId,
  });
};
