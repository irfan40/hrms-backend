import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { app } from '../src/app';
import { rawRequest, bearer } from './setup/authedSupertest';
import { UserModel } from '../src/modules/admin/user/user.model';
import { hashPassword } from '../src/common/auth/password';
import { signAccessToken } from '../src/common/auth/token';
import { AuditLogModel } from '../src/common/audit/audit.model';

let mongoServer: MongoMemoryServer;

const PASSWORD = 'Correct-horse-42';

const createUser = async (username: string, role: 'Admin' | 'HR' | 'Manager' | 'ESS', extra: Record<string, unknown> = {}) =>
  UserModel.create({
    username,
    empName: `${username} name`,
    role,
    status: 'Enabled',
    passwordHash: await hashPassword(PASSWORD),
    ...extra,
  });

const login = (username: string, password = PASSWORD) =>
  rawRequest(app).post('/api/v1/auth/login').send({ username, password });

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe('Authentication', () => {
  beforeAll(async () => {
    await createUser('alice.admin', 'Admin', { email: 'alice@example.com' });
    await createUser('evan.ess', 'ESS', { employeeId: 'EMP-1001' });
    await createUser('harry.hr', 'HR');
    await createUser('dora.disabled', 'ESS', { status: 'Disabled' });
    await createUser('lou.locked', 'ESS');
  });

  it('rejects requests without a token', async () => {
    const res = await rawRequest(app).get('/api/v1/employees');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('ignores spoofed identity headers', async () => {
    const res = await rawRequest(app)
      .get('/api/v1/employees')
      .set('x-user-id', 'user-1')
      .set('x-user-role', 'Admin');
    expect(res.status).toBe(401);
  });

  it('rejects tampered, foreign-signed and expired tokens', async () => {
    const good = signAccessToken({ sub: new mongoose.Types.ObjectId().toHexString(), username: 'x', name: 'x', role: 'ESS' }).token;
    const [h, b, s] = good.split('.');
    const forgedBody = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(b, 'base64url').toString()), role: 'Admin' })).toString('base64url');
    expect((await rawRequest(app).get('/api/v1/employees').set('Authorization', `Bearer ${h}.${forgedBody}.${s}`)).status).toBe(401);

    const expired = signAccessToken({ sub: new mongoose.Types.ObjectId().toHexString(), username: 'x', name: 'x', role: 'Admin' }, -10).token;
    expect((await rawRequest(app).get('/api/v1/employees').set('Authorization', `Bearer ${expired}`)).status).toBe(401);

    expect((await rawRequest(app).get('/api/v1/employees').set('Authorization', 'Bearer not.a.token')).status).toBe(401);
  });

  it('keeps health public', async () => {
    const res = await rawRequest(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.database.isConnected).toBe(true);
  });

  it('keeps the liveness and readiness probes public', async () => {
    expect((await rawRequest(app).get('/health/live')).status).toBe(200);
    expect((await rawRequest(app).get('/health/ready')).status).toBe(200);
  });

  it('signs in by username or email and returns a working token', async () => {
    const res = await login('alice.admin');
    expect(res.status).toBe(200);
    expect(res.body.data.token).toBeDefined();
    expect(res.body.data.user.role).toBe('Admin');
    expect(res.body.data.user).not.toHaveProperty('passwordHash');

    const byEmail = await login('alice@example.com');
    expect(byEmail.status).toBe(200);

    const me = await rawRequest(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${res.body.data.token}`);
    expect(me.status).toBe(200);
    expect(me.body.data.username).toBe('alice.admin');
  });

  it('gives the same answer for unknown user and wrong password', async () => {
    const a = await login('nobody', PASSWORD);
    const b = await login('alice.admin', 'Wrong-password-1');
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body.message).toBe(b.body.message);
  });

  it('refuses disabled accounts', async () => {
    const res = await login('dora.disabled');
    expect(res.status).toBe(403);
  });

  it('locks an account after repeated failures', async () => {
    for (let i = 0; i < 5; i++) await login('lou.locked', 'Wrong-password-1');
    const res = await login('lou.locked');
    expect(res.status).toBe(423);
  });

  it('revokes the token on logout', async () => {
    const { body } = await login('harry.hr');
    const auth = `Bearer ${body.data.token}`;
    expect((await rawRequest(app).post('/api/v1/auth/logout').set('Authorization', auth)).status).toBe(200);
    expect((await rawRequest(app).get('/api/v1/auth/me').set('Authorization', auth)).status).toBe(401);
  });

  it('changes the password, signs out old sessions and issues a new token', async () => {
    const { body } = await login('evan.ess');
    const oldAuth = `Bearer ${body.data.token}`;

    const weak = await rawRequest(app)
      .post('/api/v1/auth/password')
      .set('Authorization', oldAuth)
      .send({ currentPassword: PASSWORD, newPassword: 'short' });
    expect(weak.status).toBe(400);

    const res = await rawRequest(app)
      .post('/api/v1/auth/password')
      .set('Authorization', oldAuth)
      .send({ currentPassword: PASSWORD, newPassword: 'New-password-2026' });
    expect(res.status).toBe(200);

    expect((await rawRequest(app).get('/api/v1/auth/me').set('Authorization', oldAuth)).status).toBe(401);
    expect(
      (await rawRequest(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${res.body.data.token}`)).status
    ).toBe(200);
    expect((await login('evan.ess', 'New-password-2026')).status).toBe(200);
  });

  it('writes audit entries for sign-in events', async () => {
    const count = await AuditLogModel.countDocuments({ action: { $in: ['auth.login', 'auth.login_failed'] } });
    expect(count).toBeGreaterThan(0);
  });
});

describe('Authorization', () => {
  const ess = bearer({ role: 'ESS', employeeId: 'EMP-1001' });
  const hr = bearer({ role: 'HR' });
  const manager = bearer({ role: 'Manager' });

  it('keeps ESS users out of HR data', async () => {
    expect((await rawRequest(app).get('/api/v1/employees').set('Authorization', ess)).status).toBe(403);
    expect((await rawRequest(app).get('/api/v1/payroll/disbursements').set('Authorization', ess)).status).toBe(403);
    expect((await rawRequest(app).get('/api/v1/recruitment/candidates').set('Authorization', ess)).status).toBe(403);
  });

  it('keeps managers out of payroll and limits them to reading employee records', async () => {
    expect((await rawRequest(app).get('/api/v1/payroll/disbursements').set('Authorization', manager)).status).toBe(403);
    expect((await rawRequest(app).post('/api/v1/employees').set('Authorization', manager).send({})).status).toBe(403);
  });

  it('allows HR into HR data but not into user accounts or the audit log', async () => {
    expect((await rawRequest(app).get('/api/v1/employees').set('Authorization', hr)).status).toBe(200);
    expect((await rawRequest(app).get('/api/v1/admin/users').set('Authorization', hr)).status).toBe(403);
    expect((await rawRequest(app).get('/api/v1/admin/audit-logs').set('Authorization', hr)).status).toBe(403);
  });

  it('lets an admin read the audit log', async () => {
    const res = await rawRequest(app).get('/api/v1/admin/audit-logs').set('Authorization', bearer({ role: 'Admin' }));
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
  });

  it('keeps the purge endpoint disabled unless explicitly enabled', async () => {
    const res = await rawRequest(app)
      .delete('/api/v1/admin/purge-admin-data')
      .set('Authorization', bearer({ role: 'Admin' }))
      .send({ confirm: 'PURGE_ADMIN_DATA' });
    expect(res.status).toBe(403);
    const asHr = await rawRequest(app).delete('/api/v1/admin/purge-admin-data').set('Authorization', hr);
    expect(asHr.status).toBe(403);
  });

  it('only lets admins create user accounts, defaulting to least privilege', async () => {
    const denied = await rawRequest(app)
      .post('/api/v1/admin/users')
      .set('Authorization', hr)
      .send({ username: 'mallory', empName: 'Mallory', role: 'Admin' });
    expect(denied.status).toBe(403);

    const created = await rawRequest(app)
      .post('/api/v1/admin/users')
      .set('Authorization', bearer({ role: 'Admin' }))
      .send({ username: 'new.person', empName: 'New Person', password: 'Initial-pass-123' });
    expect(created.status).toBe(201);
    expect(created.body.data.role).toBe('ESS');
    expect(created.body.data).not.toHaveProperty('passwordHash');
    expect((await login('new.person', 'Initial-pass-123')).body.data.user.mustChangePassword).toBe(true);
  });

  it('allows only the auth endpoints until a temporary password is changed', async () => {
    await rawRequest(app)
      .post('/api/v1/admin/users')
      .set('Authorization', bearer({ role: 'Admin' }))
      .send({ username: 'temp.user', empName: 'Temp User', role: 'HR', password: 'Temporary-pass-1' });
    const first = await login('temp.user', 'Temporary-pass-1');
    const tempAuth = `Bearer ${first.body.data.token}`;

    const blocked = await rawRequest(app).get('/api/v1/employees').set('Authorization', tempAuth);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
    expect((await rawRequest(app).get('/api/v1/auth/me').set('Authorization', tempAuth)).status).toBe(200);

    const changed = await rawRequest(app)
      .post('/api/v1/auth/password')
      .set('Authorization', tempAuth)
      .send({ currentPassword: 'Temporary-pass-1', newPassword: 'Permanent-pass-22' });
    expect(changed.status).toBe(200);
    expect(changed.body.data.user.mustChangePassword).toBe(false);
    const ok = await rawRequest(app).get('/api/v1/employees').set('Authorization', `Bearer ${changed.body.data.token}`);
    expect(ok.status).toBe(200);
  });
});

describe('Input hardening', () => {
  it('rejects MongoDB operators in JSON bodies', async () => {
    const res = await rawRequest(app).post('/api/v1/auth/login').send({ username: { $ne: null }, password: { $ne: null } });
    expect(res.status).toBe(400);
  });

  it('treats bracketed query parameters as plain strings', async () => {
    const res = await rawRequest(app)
      .get('/api/v1/leave?employeeName[$ne]=x')
      .set('Authorization', bearer({ role: 'Admin' }));
    expect(res.status).toBeLessThan(500);
  });

  it('rejects oversized bodies', async () => {
    const big = 'x'.repeat(2 * 1024 * 1024);
    const res = await rawRequest(app).post('/api/v1/auth/login').send({ username: big, password: 'x' });
    expect(res.status).toBe(413);
  });

  it('does not reflect arbitrary origins', async () => {
    const res = await rawRequest(app).get('/health').set('Origin', 'https://evil.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});
