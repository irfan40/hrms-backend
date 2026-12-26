/**
 * Test helper mapped in place of `supertest` (see jest.config.js).
 * Every request is signed with a valid Admin access token unless the test sets its own
 * Authorization header. Use `rawRequest` (or `.set('Authorization', '')`) for anonymous calls.
 */
import type { Application } from 'express';
import mongoose from 'mongoose';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const realRequest = require('supertest/index.js');
import { signAccessToken, Role } from '../../src/common/auth/token';

export const tokenFor = (opts: { id?: string; role?: Role; name?: string; username?: string; employeeId?: string } = {}): string =>
  signAccessToken({
    sub: opts.id || new mongoose.Types.ObjectId().toHexString(),
    username: opts.username || 'test-admin',
    name: opts.name || 'Test Admin',
    role: opts.role || 'Admin',
    employeeId: opts.employeeId,
  }).token;

export const bearer = (opts: Parameters<typeof tokenFor>[0] = {}): string => `Bearer ${tokenFor(opts)}`;

const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'] as const;

const defaultAuth = bearer();

function authedRequest(app: Application | string) {
  const agent = realRequest(app);
  const wrapped: Record<string, (url: string) => any> = {};
  for (const m of METHODS) {
    wrapped[m] = (url: string) => agent[m](url).set('Authorization', defaultAuth);
  }
  return wrapped as unknown as ReturnType<typeof realRequest>;
}

export const rawRequest = realRequest;
export default authedRequest;
module.exports = Object.assign(authedRequest, { default: authedRequest, rawRequest, tokenFor, bearer });
