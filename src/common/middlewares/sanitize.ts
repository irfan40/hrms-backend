import { Request, Response, NextFunction } from 'express';
import { AppError } from '../errors/AppError';

const MAX_DEPTH = 20;

/** Returns the first key that could act as a MongoDB operator, or null. */
const findOperatorKey = (value: unknown, depth = 0): string | null => {
  if (depth > MAX_DEPTH) return '(nesting too deep)';
  if (value === null || typeof value !== 'object') return null;
  if (Array.isArray(value)) {
    for (const v of value) {
      const hit = findOperatorKey(v, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (k.startsWith('$') || k === '__proto__' || k === 'constructor' || k === 'prototype') return k;
    const hit = findOperatorKey(v, depth + 1);
    if (hit) return hit;
  }
  return null;
};

/**
 * Rejects request bodies and query strings that carry MongoDB operators ($ne, $where, $regex, ...)
 * or prototype-pollution keys. Query strings are parsed in "simple" mode (see app.ts), so they can
 * only hold strings and string arrays; this check is defence in depth for both.
 */
export const rejectOperatorInjection = (req: Request, _res: Response, next: NextFunction): void => {
  const hit = findOperatorKey(req.body) || findOperatorKey(req.query) || findOperatorKey(req.params);
  if (hit) return next(AppError.badRequest(`Field name '${hit}' is not allowed`));
  next();
};
