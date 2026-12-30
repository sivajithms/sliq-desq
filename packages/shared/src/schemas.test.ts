import { describe, expect, it } from 'vitest';
import {
  createCommentSchema,
  createMemberSchema,
  createTicketSchema,
  loginSchema,
  signupSchema,
  ticketFilterQuerySchema,
  updateMemberRoleSchema,
  updateTicketSchema,
  uuidSchema,
} from './schemas.js';

const VALID_UUID = '11111111-1111-4111-8111-111111111111';

describe('shared/schemas', () => {
  it('validates UUIDs strictly', () => {
    expect(uuidSchema.safeParse(VALID_UUID).success).toBe(true);
    expect(uuidSchema.safeParse('not-a-uuid').success).toBe(false);
    expect(uuidSchema.safeParse('').success).toBe(false);
  });

  it('validates signupSchema and normalizes email', () => {
    const ok = signupSchema.parse({
      organizationName: '  Acme Corp  ',
      name: '  Alice  ',
      email: '  ALICE@Acme.TEST ',
      password: 'Password123!',
    });
    expect(ok).toEqual({
      organizationName: 'Acme Corp',
      name: 'Alice',
      email: 'alice@acme.test',
      password: 'Password123!',
    });

    expect(
      signupSchema.safeParse({
        organizationName: 'A',
        name: 'Alice',
        email: 'alice@acme.test',
        password: 'Password123!',
      }).success,
    ).toBe(false);

    expect(
      signupSchema.safeParse({
        organizationName: 'Acme',
        name: 'Alice',
        email: 'not-an-email',
        password: 'Password123!',
      }).success,
    ).toBe(false);

    expect(
      signupSchema.safeParse({
        organizationName: 'Acme',
        name: 'Alice',
        email: 'alice@acme.test',
        password: 'short',
      }).success,
    ).toBe(false);

    expect(
      signupSchema.safeParse({
        organizationName: 'Acme',
        name: 'Alice',
        email: 'alice@acme.test',
        password: 'x'.repeat(129),
      }).success,
    ).toBe(false);
  });

  it('validates loginSchema', () => {
    expect(loginSchema.parse({ email: ' USER@TEST.COM ', password: 'a' })).toEqual({
      email: 'user@test.com',
      password: 'a',
    });
    expect(loginSchema.safeParse({ email: 'user@test.com', password: '' }).success).toBe(
      false,
    );
  });

  it('validates member schemas', () => {
    expect(
      createMemberSchema.safeParse({
        name: 'Bob',
        email: 'bob@acme.test',
        role: 'agent',
        password: 'Password123!',
      }).success,
    ).toBe(true);
    expect(
      createMemberSchema.safeParse({
        name: 'Bob',
        email: 'bob@acme.test',
        role: 'superadmin',
        password: 'Password123!',
      }).success,
    ).toBe(false);
    expect(updateMemberRoleSchema.safeParse({ role: 'viewer' }).success).toBe(true);
    expect(updateMemberRoleSchema.safeParse({ role: 'owner' }).success).toBe(false);
  });

  it('validates createTicketSchema defaults and boundaries', () => {
    const parsed = createTicketSchema.parse({
      title: '  Help needed  ',
      description: '  Details here  ',
    });
    expect(parsed.priority).toBe('medium');
    expect(parsed.title).toBe('Help needed');
    expect(parsed.description).toBe('Details here');

    expect(
      createTicketSchema.safeParse({
        title: 'Valid title',
        description: 'Valid description',
        assigneeId: null,
      }).success,
    ).toBe(true);
    expect(
      createTicketSchema.safeParse({
        title: 'Valid title',
        description: 'Valid description',
        assigneeId: VALID_UUID,
      }).success,
    ).toBe(true);
    expect(
      createTicketSchema.safeParse({
        title: 'No',
        description: 'Valid description',
      }).success,
    ).toBe(false);
    expect(
      createTicketSchema.safeParse({
        title: 'Valid title',
        description: '   ',
      }).success,
    ).toBe(false);
    expect(
      createTicketSchema.safeParse({
        title: 'Valid title',
        description: 'x'.repeat(4001),
      }).success,
    ).toBe(false);
    expect(
      createTicketSchema.safeParse({
        title: 'Valid title',
        description: 'desc',
        assigneeId: 'bad-id',
      }).success,
    ).toBe(false);
  });

  it('requires at least one field in updateTicketSchema', () => {
    expect(updateTicketSchema.safeParse({}).success).toBe(false);
    expect(updateTicketSchema.safeParse({ status: 'resolved' }).success).toBe(true);
    expect(updateTicketSchema.safeParse({ priority: 'urgent' }).success).toBe(true);
    expect(updateTicketSchema.safeParse({ assigneeId: null }).success).toBe(true);
    expect(updateTicketSchema.safeParse({ assigneeId: VALID_UUID }).success).toBe(true);
  });

  it('validates and coerces ticketFilterQuerySchema', () => {
    expect(ticketFilterQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
    expect(
      ticketFilterQuerySchema.parse({
        status: 'open',
        priority: 'high',
        assigneeId: 'unassigned',
        page: '3',
        limit: '50',
      }),
    ).toEqual({
      status: 'open',
      priority: 'high',
      assigneeId: 'unassigned',
      page: 3,
      limit: 50,
    });
    expect(ticketFilterQuerySchema.safeParse({ assigneeId: VALID_UUID }).success).toBe(
      true,
    );
    expect(ticketFilterQuerySchema.safeParse({ assigneeId: 'nope' }).success).toBe(false);
    expect(ticketFilterQuerySchema.safeParse({ page: 0 }).success).toBe(false);
    expect(ticketFilterQuerySchema.safeParse({ limit: 101 }).success).toBe(false);
    expect(ticketFilterQuerySchema.safeParse({ status: 'archived' }).success).toBe(false);
  });

  it('validates createCommentSchema', () => {
    expect(createCommentSchema.parse({ body: '  Reply  ' })).toEqual({ body: 'Reply' });
    expect(createCommentSchema.safeParse({ body: '   ' }).success).toBe(false);
    expect(createCommentSchema.safeParse({ body: 'x'.repeat(4001) }).success).toBe(false);
  });
});
