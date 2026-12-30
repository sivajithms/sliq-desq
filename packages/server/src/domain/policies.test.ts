import { ALLOWED_STATUS_TRANSITIONS, ROLES, TICKET_STATUSES } from '@sliqdesk/shared';
import { describe, expect, it } from 'vitest';
import {
  assertCanAddComment,
  assertCanCreateTicket,
  assertCanManageMembers,
  assertCanUpdateTicket,
  assertValidStatusTransition,
  canAddComment,
  canCreateTicket,
  canManageMembers,
  canUpdateTicket,
} from './policies.js';
import { ConflictError, ForbiddenError } from './errors.js';

describe('domain/policies', () => {
  it('enforces boolean RBAC helpers for every role', () => {
    expect(canCreateTicket('admin')).toBe(true);
    expect(canCreateTicket('agent')).toBe(true);
    expect(canCreateTicket('viewer')).toBe(false);

    expect(canAddComment('admin')).toBe(true);
    expect(canAddComment('agent')).toBe(true);
    expect(canAddComment('viewer')).toBe(false);

    expect(canManageMembers('admin')).toBe(true);
    expect(canManageMembers('agent')).toBe(false);
    expect(canManageMembers('viewer')).toBe(false);
  });

  it('enforces create ticket permissions', () => {
    expect(() => assertCanCreateTicket('admin')).not.toThrow();
    expect(() => assertCanCreateTicket('agent')).not.toThrow();
    expect(() => assertCanCreateTicket('viewer')).toThrow(ForbiddenError);
  });

  it('enforces comment permissions and closed ticket immutability', () => {
    expect(() => assertCanAddComment('admin', 'open')).not.toThrow();
    expect(() => assertCanAddComment('agent', 'in_progress')).not.toThrow();
    expect(() => assertCanAddComment('admin', 'resolved')).not.toThrow();
    expect(() => assertCanAddComment('viewer', 'open')).toThrow(ForbiddenError);
    expect(() => assertCanAddComment('viewer', 'closed')).toThrow(ForbiddenError);
    expect(() => assertCanAddComment('admin', 'closed')).toThrow(ConflictError);
    expect(() => assertCanAddComment('agent', 'closed')).toThrow(ConflictError);
  });

  it('enforces ticket update permissions across roles, statuses, and ownership', () => {
    for (const role of ROLES) {
      const actor = { userId: 'u-self', role };
      for (const status of TICKET_STATUSES) {
        for (const assigneeId of [null, 'u-self', 'u-other']) {
          const allowed =
            status !== 'closed' &&
            (role === 'admin' ||
              (role === 'agent' && (assigneeId === null || assigneeId === 'u-self')));
          expect(
            canUpdateTicket(actor, { status, assigneeId }),
            `${role}/${status}/${String(assigneeId)}`,
          ).toBe(allowed);
        }
      }
    }

    const admin = { userId: 'u-admin', role: 'admin' as const };
    const agent = { userId: 'u-agent', role: 'agent' as const };
    const viewer = { userId: 'u-viewer', role: 'viewer' as const };

    expect(() =>
      assertCanUpdateTicket(agent, { status: 'open', assigneeId: null }),
    ).not.toThrow();
    expect(() =>
      assertCanUpdateTicket(agent, { status: 'open', assigneeId: 'u-agent' }),
    ).not.toThrow();
    expect(() =>
      assertCanUpdateTicket(agent, { status: 'open', assigneeId: 'someone-else' }),
    ).toThrow(ForbiddenError);
    expect(() =>
      assertCanUpdateTicket(admin, { status: 'closed', assigneeId: null }),
    ).toThrow(ConflictError);
    expect(() =>
      assertCanUpdateTicket(agent, { status: 'closed', assigneeId: 'someone-else' }),
    ).toThrow(ConflictError);
    expect(() =>
      assertCanUpdateTicket(viewer, { status: 'open', assigneeId: null }),
    ).toThrow(ForbiddenError);
  });

  it('enforces the complete status transition matrix', () => {
    for (const from of TICKET_STATUSES) {
      for (const to of TICKET_STATUSES) {
        const valid = from === to || ALLOWED_STATUS_TRANSITIONS[from].includes(to);
        if (valid) {
          expect(() => assertValidStatusTransition(from, to)).not.toThrow();
        } else {
          expect(() => assertValidStatusTransition(from, to)).toThrow(ConflictError);
        }
      }
    }
  });

  it('restricts member management to admins', () => {
    expect(() => assertCanManageMembers('admin')).not.toThrow();
    expect(() => assertCanManageMembers('agent')).toThrow(ForbiddenError);
    expect(() => assertCanManageMembers('viewer')).toThrow(ForbiddenError);
  });
});
