import { NextFunction, Request, Response } from 'express';

/**
 * Many modules record who acted ("performedBy", "approvedBy", ...) from a field in the request body.
 * A client could put any name there. For signed-in requests, those fields are replaced with the
 * name from the verified session, so history and approvals always show the real actor.
 * (`verifiedBy` and `issuedBy` are left alone: they can name an outside verifier or a letter signatory.)
 *
 * - Fields in ACTOR_FIELDS are overwritten only when the client sent them (adding e.g. `approvedBy`
 *   to a request that did not have one could change its meaning).
 * - `performedBy` is also filled in when absent, replacing the "System Admin" defaults that
 *   several services fall back to. Validators that do not know the field strip it.
 */
const ACTOR_FIELDS = [
  'performedBy',
  'approvedBy',
  'rejectedBy',
  'decidedBy',
  'reviewedBy',
  'processedBy',
  'updatedBy',
  'changedBy',
  'approverName',
  'cancelledBy',
  'paidBy',
  'disbursedBy',
  'actionBy',
] as const;

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function attributeActor(req: Request, _res: Response, next: NextFunction): void {
  const user = req.user;
  const body = req.body;
  if (!user || !MUTATING.has(req.method) || !body || typeof body !== 'object' || Array.isArray(body)) return next();

  const actorName = user.name || user.username || user.id;
  for (const field of ACTOR_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(body, field)) body[field] = actorName;
  }
  if (!Object.prototype.hasOwnProperty.call(body, 'performedBy')) body.performedBy = actorName;
  next();
}
