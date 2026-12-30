import { describe, expect, it } from 'vitest';
import {
  assertCanAddComment,
  assertCanCreateTicket,
  assertCanManageMembers,
  assertCanUpdateTicket,
  assertValidStatusTransition,
  canUpdateTicket,
} from './policies.js';
import { ConflictError, ForbiddenError } from './errors.js';

describe('domain/policies', () => {
  it('enforces create ticket permissions', () => {
    expect(() => assertCanCreateTicket('admin')).not.toThrow();
    expect(() => assertCanCreateTicket('agent')).not.toThrow();
    expect(() => assertCanCreateTicket('viewer')).toThrow(ForbiddenError);
  });

  it('enforces comment permissions and closed ticket immutability', () => {
    expect(() => assertCanAddComment('admin', 'open')).not.toThrow();
    expect(() => assertCanAddComment('agent', 'in_progress')).not.toThrow();
    expect(() => assertCanAddComment('viewer', 'open')).toThrow(ForbiddenError);
    expect(() => assertCanAddComment('admin', 'closed')).toThrow(ConflictError);
    expect(() => assertCanAddComment('agent', 'closed')).toThrow(ConflictError);
  });

  it('enforces ticket update permissions by role and assignment', () => {
    const admin = { userId: 'u-admin', role: 'admin' as const };
    const agent = { userId: 'u-agent', role: 'agent' as const };
    const viewer = { userId: 'u-viewer', role: 'viewer' as const };

    expect(canUpdateTicket(admin, { status: 'open', assigneeId: 'other' })).toBe(true);
    expect(canUpdateTicket(admin, { status: 'closed', assigneeId: null })).toBe(false);

    expect(canUpdateTicket(agent, { status: 'open', assigneeId: null })).toBe(true);
    expect(canUpdateTicket(agent, { status: 'open', assigneeId: 'u-agent' })).toBe(true);
    expect(canUpdateTicket(agent, { status: 'open', assigneeId: 'someone-else' })).toBe(
      false,
    );

    expect(() =>
      assertCanUpdateTicket(agent, { status: 'open', assigneeId: 'someone-else' }),
    ).toThrow(ForbiddenError);
    expect(() =>
      assertCanUpdateTicket(admin, { status: 'closed', assigneeId: null }),
    ).toThrow(ConflictError);
    expect(() =>
      assertCanUpdateTicket(viewer, { status: 'open', assigneeId: null }),
    ).toThrow(ForbiddenError);
  });

  it('enforces allowed status transitions', () => {
    expect(() => assertValidStatusTransition('open', 'in_progress')).not.toThrow();
    expect(() => assertValidStatusTransition('open', 'resolved')).not.toThrow();
    expect(() => assertValidStatusTransition('open', 'closed')).not.toThrow();
    expect(() => assertValidStatusTransition('resolved', 'in_progress')).not.toThrow();
    expect(() => assertValidStatusTransition('resolved', 'open')).toThrow(ConflictError);
    expect(() => assertValidStatusTransition('closed', 'open')).toThrow(ConflictError);
    expect(() => assertValidStatusTransition('closed', 'in_progress')).toThrow(
      ConflictError,
    );
  });

  it('restricts member management to admins', () => {
    expect(() => assertCanManageMembers('admin')).not.toThrow();
    expect(() => assertCanManageMembers('agent')).toThrow(ForbiddenError);
    expect(() => assertCanManageMembers('viewer')).toThrow(ForbiddenError);
  });
});
