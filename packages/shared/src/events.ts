import type { TicketPriority, TicketStatus } from './domain.js';
import type { CommentDto, TicketDto } from './schemas.js';

export const SOCKET_EVENTS = {
  TICKET_CREATED: 'ticket:created',
  TICKET_UPDATED: 'ticket:updated',
  COMMENT_CREATED: 'comment:created',
  SLA_OVERDUE: 'sla:overdue',
  MEMBER_CHANGED: 'member:changed',
  SESSION_REVOKED: 'session:revoked',
} as const;

export interface SlaOverduePayload {
  ticketId: string;
  organizationId: string;
  title: string;
  priority: TicketPriority;
  status: TicketStatus;
  slaDueAt: string;
  slaOverdueAt: string;
}

export interface CommentCreatedPayload {
  ticketId: string;
  comment: CommentDto;
}

export interface MemberChangedPayload {
  action: 'added' | 'updated' | 'removed';
  memberId: string;
}

export interface SessionRevokedPayload {
  reason: string;
}

export interface ServerToClientEvents {
  [SOCKET_EVENTS.TICKET_CREATED]: (ticket: TicketDto) => void;
  [SOCKET_EVENTS.TICKET_UPDATED]: (ticket: TicketDto) => void;
  [SOCKET_EVENTS.COMMENT_CREATED]: (payload: CommentCreatedPayload) => void;
  [SOCKET_EVENTS.SLA_OVERDUE]: (payload: SlaOverduePayload) => void;
  [SOCKET_EVENTS.MEMBER_CHANGED]: (payload: MemberChangedPayload) => void;
  [SOCKET_EVENTS.SESSION_REVOKED]: (payload: SessionRevokedPayload) => void;
}

// No client-to-server mutations; all writes go through authenticated REST endpoints.
export type ClientToServerEvents = Record<string, never>;
