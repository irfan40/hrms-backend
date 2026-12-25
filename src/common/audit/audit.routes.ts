import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { AuditLogModel } from './audit.model';
import { sendResponse } from '../utils/apiResponse';

const router = Router();

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  action: z.string().max(100).optional(),
  entity: z.string().max(100).optional(),
  entityId: z.string().max(100).optional(),
  actorId: z.string().max(100).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const q = querySchema.parse(req.query);
    const filter: Record<string, unknown> = {};
    if (q.action) filter.action = q.action;
    if (q.entity) filter.entity = q.entity;
    if (q.entityId) filter.entityId = q.entityId;
    if (q.actorId) filter.actorId = q.actorId;
    if (q.from || q.to) {
      filter.createdAt = { ...(q.from && { $gte: q.from }), ...(q.to && { $lte: q.to }) };
    }
    const [items, total] = await Promise.all([
      AuditLogModel.find(filter).sort({ createdAt: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(),
      AuditLogModel.countDocuments(filter),
    ]);
    sendResponse({
      res,
      data: items,
      pagination: { totalItems: total, currentPage: q.page, pageSize: q.limit, totalPages: Math.ceil(total / q.limit) || 1 },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
