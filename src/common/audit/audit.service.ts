import { Request } from 'express';
import { AuditLogModel } from './audit.model';
import { logger } from '../utils/logger';

export interface AuditActor {
  id?: string;
  name?: string;
  role?: string;
}

export interface AuditEntry {
  actor?: AuditActor;
  action: string;
  entity: string;
  entityId?: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  meta?: Record<string, unknown>;
  requestId?: string;
  ip?: string;
}

/** Extracts the acting user from a request for audit entries. */
export const actorFrom = (req: Request): AuditActor => ({
  id: req.user?.id,
  name: req.user?.name,
  role: req.user?.role,
});

/**
 * Records an audit entry. A failure to write the entry is logged but never fails the
 * business operation that triggered it.
 */
export async function auditLog(entry: AuditEntry): Promise<void> {
  try {
    await AuditLogModel.create({
      actorId: entry.actor?.id,
      actorName: entry.actor?.name,
      actorRole: entry.actor?.role,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId,
      before: entry.before,
      after: entry.after,
      meta: entry.meta,
      requestId: entry.requestId,
      ip: entry.ip,
    });
  } catch (err) {
    logger.error('audit_write_failed', { action: entry.action, entity: entry.entity, error: (err as Error).message });
  }
}

const AUDITED_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Route-group middleware: records every successful mutating request (who, what, when, target id).
 * Field-level before/after values are recorded by services where they matter (users, salaries).
 */
export const auditMutations = (entity: string) => {
  return (req: Request, res: any, next: () => void): void => {
    if (!AUDITED_METHODS.has(req.method)) return next();
    res.on('finish', () => {
      if (res.statusCode >= 400) return;
      void auditLog({
        actor: actorFrom(req),
        action: `${entity}.${req.method.toLowerCase()}`,
        entity,
        entityId: typeof req.params?.id === 'string' ? req.params.id : undefined,
        meta: { path: req.originalUrl.split('?')[0], status: res.statusCode },
        requestId: req.requestId,
        ip: req.ip,
      });
    });
    next();
  };
};
