import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';

// Accept a caller-supplied id only if it is short and plain, so it cannot inject into logs.
const SAFE_ID = /^[A-Za-z0-9._-]{1,64}$/;

export const requestIdMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  const incoming = req.headers['x-request-id'];
  const reqId = typeof incoming === 'string' && SAFE_ID.test(incoming) ? incoming : uuidv4();
  req.requestId = reqId;
  res.setHeader('X-Request-Id', reqId);
  next();
};
