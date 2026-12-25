import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { app } from '../src/app';
import { rawRequest, bearer } from './setup/authedSupertest';
import { EmployeeModel } from '../src/modules/employee/employee.model';

let mongoServer: MongoMemoryServer;
let employeeObjectId: string;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  const emp = await EmployeeModel.create({
    employeeId: 'EMP-SELF-1',
    firstName: 'Rita',
    lastName: 'Menon',
    name: 'Rita Menon',
    email: 'rita.menon@example.test',
    department: 'Finance',
    jobTitle: 'Accountant',
  });
  employeeObjectId = emp._id.toString();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

const ess = (employeeId?: string) => bearer({ role: 'ESS', name: 'Rita Menon', username: 'rita', employeeId });

describe('own employee record (/api/v1/profile/employee)', () => {
  it('lets an employee without HR rights read their own record by its code', async () => {
    const res = await rawRequest(app).get('/api/v1/profile/employee').set('Authorization', ess('EMP-SELF-1'));
    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe('rita.menon@example.test');
  });

  it('still keeps the HR employee list closed to them', async () => {
    const res = await rawRequest(app).get('/api/v1/employees').set('Authorization', ess('EMP-SELF-1'));
    expect(res.status).toBe(403);
  });

  it('saves personal details and recomputes the full name', async () => {
    const res = await rawRequest(app)
      .patch('/api/v1/profile/employee')
      .set('Authorization', ess(employeeObjectId))
      .send({ middleName: 'K', nationality: 'Indian', bloodType: 'B+', phone: '+91 98450 00000' });
    expect(res.status).toBe(200);
    const saved = await EmployeeModel.findById(employeeObjectId).lean();
    expect(saved?.name).toBe('Rita K Menon');
    expect(saved?.nationality).toBe('Indian');
    expect(saved?.phone).toBe('+91 98450 00000');
  });

  it('refuses fields that belong to HR', async () => {
    const res = await rawRequest(app)
      .patch('/api/v1/profile/employee')
      .set('Authorization', ess('EMP-SELF-1'))
      .send({ jobTitle: 'CFO', department: 'Board' });
    expect(res.status).toBe(400);
    const saved = await EmployeeModel.findById(employeeObjectId).lean();
    expect(saved?.jobTitle).toBe('Accountant');
  });

  it('returns no record when the account is not linked to anyone', async () => {
    const res = await rawRequest(app).get('/api/v1/profile/employee').set('Authorization', ess());
    expect(res.status).toBe(200);
    expect(res.body.data).toBeNull();
  });
});
