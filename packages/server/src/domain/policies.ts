import {
  canTransitionStatus,
  isTicketMutable,
  type Role,
  type TicketStatus,
} from '@sliqdesk/shared';
import { ConflictError, ForbiddenError } from './errors.js';

export interface PolicyActor {
  userId: string;
  role: Role;
}

export interface PolicyTicket {
  status: TicketStatus;
  assigneeId: string | null;
}

export function canCreateTicket(role: Role): boolean {
  return role === 'admin' || role === 'agent';
}

export function canAddComment(role: Role): boolean {
  return role === 'admin' || role === 'agent';
}

export function canManageMembers(role: Role): boolean {
  return role === 'admin';
}

export function canUpdateTicket(actor: PolicyActor, ticket: PolicyTicket): boolean {
  if (!isTicketMutable(ticket.status)) {
    return false;
  }
  if (actor.role === 'admin') {
    return true;
  }
  if (actor.role === 'agent') {
    return ticket.assigneeId === null || ticket.assigneeId === actor.userId;
  }
  return false;
}

export function assertCanCreateTicket(role: Role): void {
  if (!canCreateTicket(role)) {
    throw new ForbiddenError('Viewers cannot create tickets');
  }
}

export function assertCanAddComment(role: Role, status: TicketStatus): void {
  if (!canAddComment(role)) {
    throw new ForbiddenError('Viewers cannot add comments');
  }
  if (!isTicketMutable(status)) {
    throw new ConflictError('Closed tickets cannot be commented on', 'TICKET_CLOSED');
  }
}

export function assertCanUpdateTicket(actor: PolicyActor, ticket: PolicyTicket): void {
  if (actor.role === 'viewer') {
    throw new ForbiddenError('Viewers cannot update tickets');
  }
  if (!isTicketMutable(ticket.status)) {
    throw new ConflictError('Closed tickets cannot be modified', 'TICKET_CLOSED');
  }
  if (
    actor.role === 'agent' &&
    ticket.assigneeId !== null &&
    ticket.assigneeId !== actor.userId
  ) {
    throw new ForbiddenError(
      'Agents can only update tickets assigned to them or unassigned',
    );
  }
}

export function assertValidStatusTransition(
  current: TicketStatus,
  next: TicketStatus,
): void {
  if (!canTransitionStatus(current, next)) {
    throw new ConflictError(
      `Invalid status transition from "${current}" to "${next}"`,
      'INVALID_STATUS_TRANSITION',
    );
  }
}

export function assertCanManageMembers(role: Role): void {
  if (!canManageMembers(role)) {
    throw new ForbiddenError('Only admins can manage organization members');
  }
}
