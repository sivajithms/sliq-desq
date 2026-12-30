import { describe, expect, it } from 'vitest';
import { API_ROUTES } from './api.js';
import {
  ALLOWED_STATUS_TRANSITIONS,
  PRIORITY_LABELS,
  ROLE_LABELS,
  ROLES,
  STATUS_LABELS,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  canTransitionStatus,
  isTicketMutable,
  requiresSla,
} from './domain.js';

describe('shared/domain', () => {
  it('enforces the full 4x4 ticket status transition matrix', () => {
    for (const from of TICKET_STATUSES) {
      for (const to of TICKET_STATUSES) {
        const expected = from === to || ALLOWED_STATUS_TRANSITIONS[from].includes(to);
        expect(canTransitionStatus(from, to), `${from} -> ${to}`).toBe(expected);
      }
    }
  });

  it('marks only closed tickets as immutable', () => {
    expect(isTicketMutable('open')).toBe(true);
    expect(isTicketMutable('in_progress')).toBe(true);
    expect(isTicketMutable('resolved')).toBe(true);
    expect(isTicketMutable('closed')).toBe(false);
  });

  it('requires SLA only for high and urgent priorities', () => {
    expect(requiresSla('low')).toBe(false);
    expect(requiresSla('medium')).toBe(false);
    expect(requiresSla('high')).toBe(true);
    expect(requiresSla('urgent')).toBe(true);
  });

  it('provides display labels for every enum member', () => {
    for (const role of ROLES) {
      expect(ROLE_LABELS[role]).toBeTruthy();
    }
    for (const status of TICKET_STATUSES) {
      expect(STATUS_LABELS[status]).toBeTruthy();
    }
    for (const priority of TICKET_PRIORITIES) {
      expect(PRIORITY_LABELS[priority]).toBeTruthy();
    }
  });

  it('builds consistent API route paths', () => {
    expect(API_ROUTES.MEMBERS.byId('m-1')).toBe('/api/members/m-1');
    expect(API_ROUTES.TICKETS.byId('t-1')).toBe('/api/tickets/t-1');
    expect(API_ROUTES.TICKETS.comments('t-1')).toBe('/api/tickets/t-1/comments');
  });
});
