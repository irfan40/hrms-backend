import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { app } from '../src/app';
import { rawRequest, bearer } from './setup/authedSupertest';
import { EmployeeModel } from '../src/modules/employee/employee.model';

let mongoServer: MongoMemoryServer;

const hr = bearer({ role: 'HR', name: 'Hana HR', employeeId: 'EMP-HR' });
const alice = bearer({ role: 'ESS', name: 'Alice Ess', employeeId: 'EMP-A' });
const bob = bearer({ role: 'ESS', name: 'Bob Ess', employeeId: 'EMP-B' });
const managerSelf = bearer({ role: 'Manager', name: 'Max Manager', employeeId: 'EMP-M' });
const unlinked = bearer({ role: 'ESS', name: 'No Link' });

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await EmployeeModel.create([
    { employeeId: 'EMP-A', firstName: 'Alice', lastName: 'Ess', name: 'Alice Ess', email: 'alice@x.test', department: 'Ops' },
    { employeeId: 'EMP-B', firstName: 'Bob', lastName: 'Ess', name: 'Bob Ess', email: 'bob@x.test', department: 'Ops' },
    { employeeId: 'EMP-M', firstName: 'Max', lastName: 'Manager', name: 'Max Manager', email: 'max@x.test', department: 'Ops' },
    { employeeId: 'EMP-HR', firstName: 'Hana', lastName: 'HR', name: 'Hana HR', email: 'hana@x.test', department: 'HR' },
  ]);
  // Leave types are created on first read.
  await rawRequest(app).get('/api/v1/leave/types').set('Authorization', hr);
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

const types = async (): Promise<string> => {
  const res = await rawRequest(app).get('/api/v1/leave/types').set('Authorization', hr);
  return res.body.data[0].name as string;
};

describe('Leave workflow', () => {
  it('counts working days only, excluding weekends and holidays', async () => {
    await rawRequest(app)
      .post('/api/v1/leave/holidays')
      .set('Authorization', hr)
      .send({ name: 'Test Holiday', date: '2027-03-03', dayType: 'Full Day', repeatsAnnually: false });

    // Mon 2027-03-01 .. Sun 2027-03-07: five weekdays, one of them a holiday.
    const res = await rawRequest(app)
      .post('/api/v1/leave/requests')
      .set('Authorization', alice)
      .send({ leaveType: await types(), fromDate: '2027-03-01', toDate: '2027-03-07' });
    expect(res.status).toBe(201);
    expect(res.body.data.numberOfDays).toBe(4);
    expect(res.body.data.employeeName).toBe('Alice Ess');
  });

  it('files self-service requests for the signed-in employee, ignoring the body', async () => {
    const res = await rawRequest(app)
      .post('/api/v1/leave/requests')
      .set('Authorization', bob)
      .send({ employeeName: 'Alice Ess', leaveType: await types(), fromDate: '2027-04-05', toDate: '2027-04-05' });
    expect(res.status).toBe(201);
    expect(res.body.data.employeeName).toBe('Bob Ess');
  });

  it('refuses requests from accounts without an employee link', async () => {
    const res = await rawRequest(app)
      .post('/api/v1/leave/requests')
      .set('Authorization', unlinked)
      .send({ leaveType: await types(), fromDate: '2027-04-06', toDate: '2027-04-06' });
    expect(res.status).toBe(403);
  });

  it('shows self-service users only their own requests', async () => {
    const res = await rawRequest(app).get('/api/v1/leave/requests?employeeName=Alice').set('Authorization', bob);
    expect(res.status).toBe(200);
    expect(res.body.data.every((r: any) => r.employeeName === 'Bob Ess')).toBe(true);
  });

  it('enforces approval rights and the status state machine', async () => {
    const list = await rawRequest(app).get('/api/v1/leave/requests').set('Authorization', alice);
    const id = list.body.data[0].id || list.body.data[0]._id;

    const selfApprove = await rawRequest(app).patch(`/api/v1/leave/requests/${id}/status`).set('Authorization', alice).send({ status: 'Approved' });
    expect(selfApprove.status).toBe(403);

    const otherCancels = await rawRequest(app).patch(`/api/v1/leave/requests/${id}/status`).set('Authorization', bob).send({ status: 'Cancelled' });
    expect(otherCancels.status).toBe(404);

    const reject = await rawRequest(app).patch(`/api/v1/leave/requests/${id}/status`).set('Authorization', hr).send({ status: 'Rejected' });
    expect(reject.status).toBe(200);
    expect(reject.body.data.decidedBy).toBeDefined();

    const reopen = await rawRequest(app).patch(`/api/v1/leave/requests/${id}/status`).set('Authorization', hr).send({ status: 'Approved' });
    expect(reopen.status).toBe(400);
  });

  it('stops approvers deciding their own leave', async () => {
    const created = await rawRequest(app)
      .post('/api/v1/leave/requests')
      .set('Authorization', hr)
      .send({ employeeName: 'Max Manager', leaveType: await types(), fromDate: '2027-05-03', toDate: '2027-05-03' });
    expect(created.status).toBe(201);
    const res = await rawRequest(app)
      .patch(`/api/v1/leave/requests/${created.body.data.id}/status`)
      .set('Authorization', managerSelf)
      .send({ status: 'Approved' });
    expect(res.status).toBe(403);
  });

  it('reserves pending days against the balance', async () => {
    const type = await types();
    const balances = await rawRequest(app).get('/api/v1/leave/balances').set('Authorization', bob);
    const before = balances.body.data.find((b: any) => b.leaveType === type);
    expect(before.pending).toBeGreaterThan(0);
    expect(before.balance).toBe(before.entitled - before.pending - before.scheduled - before.taken);
  });

  it('keeps configuration HR-only', async () => {
    const res = await rawRequest(app).post('/api/v1/leave/types').set('Authorization', alice).send({ name: 'Free Days' });
    expect(res.status).toBe(403);
    const assign = await rawRequest(app)
      .post('/api/v1/leave/assign')
      .set('Authorization', alice)
      .send({ employeeName: 'Alice Ess', leaveType: 'x', fromDate: '2027-06-01', toDate: '2027-06-01' });
    expect(assign.status).toBe(403);
  });
});
