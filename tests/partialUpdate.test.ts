import { z } from 'zod';
import { partialUpdate } from '../src/common/utils/partialUpdate';
import { updateEmployeeSchema } from '../src/modules/employee/employee.validator';

describe('partialUpdate', () => {
  const create = z.object({
    name: z.string(),
    status: z.enum(['Active', 'Inactive']).default('Active'),
    tags: z.array(z.string()).optional().default([]),
    note: z.string().nullable().default(null),
  });

  it('leaves omitted fields out instead of filling defaults', () => {
    expect(partialUpdate(create).parse({ name: 'A' })).toEqual({ name: 'A' });
    expect(partialUpdate(create).parse({})).toEqual({});
  });

  it('still validates the fields that are sent', () => {
    expect(partialUpdate(create).parse({ status: 'Inactive', note: null })).toEqual({ status: 'Inactive', note: null });
    expect(partialUpdate(create).safeParse({ status: 'Retired' }).success).toBe(false);
  });

  it('keeps an employee PATCH to the fields it names', () => {
    expect(updateEmployeeSchema.parse({ firstName: 'Ana' })).toEqual({ firstName: 'Ana' });
  });
});
