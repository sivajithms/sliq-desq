import type {
  CommentDto,
  MemberChangedPayload,
  SlaOverduePayload,
  TicketDto,
} from '@sliqdesk/shared';

export interface RealtimePublisher {
  ticketCreated(organizationId: string, ticket: TicketDto): void;
  ticketUpdated(organizationId: string, ticket: TicketDto): void;
  commentCreated(organizationId: string, ticketId: string, comment: CommentDto): void;
  slaOverdue(payload: SlaOverduePayload): void;
  memberChanged(organizationId: string, payload: MemberChangedPayload): void;
  revokeUserSessions(userId: string, reason: string): void;
}
