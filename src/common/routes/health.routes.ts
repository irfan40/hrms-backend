import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';

const router = Router();

const dbState = async (): Promise<{ isConnected: boolean; latencyMs?: number }> => {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) return { isConnected: false };
  const started = Date.now();
  try {
    await mongoose.connection.db.admin().ping();
    return { isConnected: true, latencyMs: Date.now() - started };
  } catch {
    return { isConnected: false };
  }
};

/** Liveness: the process is up. Does not touch dependencies. */
router.get('/health/live', (_req: Request, res: Response) => {
  res.status(200).json({ status: 'UP', timestamp: new Date().toISOString() });
});

/** Readiness / general health: 503 when the database is unreachable. */
const ready = async (_req: Request, res: Response) => {
  const database = await dbState();
  res.status(database.isConnected ? 200 : 503).json({
    status: database.isConnected ? 'UP' : 'DOWN',
    timestamp: new Date().toISOString(),
    database,
  });
};
router.get('/health', ready);
router.get('/health/ready', ready);

export default router;
