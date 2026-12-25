import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { app } from '../src/app';
import { rawRequest, bearer } from './setup/authedSupertest';
import { EmployeeModel } from '../src/modules/employee/employee.model';

let mongoServer: MongoMemoryServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await EmployeeModel.create({
    employeeId: 'EMP-PRIV-1',
    firstName: 'Rita',
    lastName: 'Menon',
    name: 'Rita Menon',
    email: 'rita.menon@example.test',
    department: 'Finance',
    jobTitle: 'Accountant',
  });
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

const ask = (auth: string, body: Record<string, unknown>) =>
  rawRequest(app).post('/api/v1/ai/chat/message').set('Authorization', auth).send(body);

describe('AI assistant answers only about the signed-in user', () => {
  const outsider = bearer({ role: 'ESS', name: 'Arun Das', username: 'arun' });

  it('does not answer with a colleague named in the question', async () => {
    const res = await ask(outsider, { message: 'What is the leave balance of Rita Menon?', conversationId: 'priv-1' });
    expect(res.status).toBe(200);
    expect(res.body.data.aiResponse.text).not.toContain('Rita');
    expect(res.body.data.aiResponse.text).toContain('not linked');
  });

  it('ignores a userName or userId sent in the body', async () => {
    const res = await ask(outsider, {
      message: 'Show my leave balance',
      conversationId: 'priv-2',
      userName: 'Rita Menon',
      userId: 'EMP-PRIV-1',
    });
    expect(res.status).toBe(200);
    expect(res.body.data.aiResponse.text).not.toContain('Rita');
  });

  it('answers a linked employee about their own record', async () => {
    const self = bearer({ role: 'ESS', name: 'Rita Menon', username: 'rita', employeeId: 'EMP-PRIV-1' });
    const res = await ask(self, { message: 'Show my leave balance', conversationId: 'priv-3' });
    expect(res.status).toBe(200);
    expect(res.body.data.aiResponse.text).toContain('Rita Menon');
  });
});

