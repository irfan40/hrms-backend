import { Request } from 'express';

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      user?: {
        id: string;
        username?: string;
        name?: string;
        email?: string;
        role?: string;
        employeeId?: string;
        tokenId?: string;
        tokenExp?: number;
      };
    }
  }
}
