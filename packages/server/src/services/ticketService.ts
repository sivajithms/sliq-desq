import type {
  CommentDto,
  CreateCommentInput,
  CreateTicketInput,
  PaginatedResponse,
  TicketDetailDto,
  TicketDto,
  TicketFilterQuery,
  UpdateTicketInput,
} from '@sliqdesk/shared';
import { BadRequestError, NotFoundError } from '../domain/errors.js';
import {
  assertCanAddComment,
  assertCanCreateTicket,
  assertCanUpdateTicket,
  assertValidStatusTransition,
} from '../domain/policies.js';
import {
  computeInitialSlaDueAt,
  computeSlaOnPriorityChange,
  type SlaConfig,
} from '../domain/sla.js';
import type { RealtimePublisher } from '../realtime/types.js';
import type {
  AuthContext,
  MemberRepository,
  TicketRepository,
} from '../repositories/types.js';

export class TicketService {
  constructor(
    private readonly ticketRepo: TicketRepository,
    private readonly memberRepo: MemberRepository,
    private readonly publisher: RealtimePublisher,
    private readonly slaConfig: SlaConfig,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async listTickets(
    actor: AuthContext,
    filters: TicketFilterQuery,
  ): Promise<PaginatedResponse<TicketDto>> {
    return this.ticketRepo.list(actor.organizationId, filters);
  }

  async getTicketDetail(actor: AuthContext, ticketId: string): Promise<TicketDetailDto> {
    const ticket = await this.ticketRepo.findById(actor.organizationId, ticketId);
    if (!ticket) {
      throw new NotFoundError('Ticket not found');
    }
    const comments = await this.ticketRepo.listComments(actor.organizationId, ticketId);
    return { ticket, comments };
  }

  async createTicket(actor: AuthContext, input: CreateTicketInput): Promise<TicketDto> {
    assertCanCreateTicket(actor.role);

    const assigneeId = input.assigneeId ?? null;
    if (assigneeId !== null) {
      await this.assertActiveOrgMember(actor.organizationId, assigneeId);
    }

    const slaDueAt = computeInitialSlaDueAt(input.priority, this.now(), this.slaConfig);

    const ticket = await this.ticketRepo.create({
      organizationId: actor.organizationId,
      title: input.title,
      description: input.description,
      priority: input.priority,
      assigneeId,
      createdBy: actor.userId,
      slaDueAt,
    });

    this.publisher.ticketCreated(actor.organizationId, ticket);
    return ticket;
  }

  async updateTicket(
    actor: AuthContext,
    ticketId: string,
    input: UpdateTicketInput,
  ): Promise<TicketDto> {
    const current = await this.ticketRepo.findStateById(actor.organizationId, ticketId);
    if (!current) {
      throw new NotFoundError('Ticket not found');
    }

    assertCanUpdateTicket(
      { userId: actor.userId, role: actor.role },
      { status: current.status, assigneeId: current.assigneeId },
    );

    if (input.status !== undefined) {
      assertValidStatusTransition(current.status, input.status);
    }

    if (input.assigneeId !== undefined && input.assigneeId !== null) {
      await this.assertActiveOrgMember(actor.organizationId, input.assigneeId);
    }

    let slaDueAt: Date | null | undefined;
    let slaOverdueAt: Date | null | undefined;
    if (input.priority !== undefined && input.priority !== current.priority) {
      const nextSla = computeSlaOnPriorityChange({
        currentPriority: current.priority,
        nextPriority: input.priority,
        firstAgentResponseAt: current.firstAgentResponseAt,
        slaDueAt: current.slaDueAt,
        slaOverdueAt: current.slaOverdueAt,
        now: this.now(),
        config: this.slaConfig,
      });
      slaDueAt = nextSla.slaDueAt;
      slaOverdueAt = nextSla.slaOverdueAt;
    }

    const updated = await this.ticketRepo.update({
      organizationId: actor.organizationId,
      ticketId,
      status: input.status,
      priority: input.priority,
      assigneeId: input.assigneeId,
      slaDueAt,
      slaOverdueAt,
    });

    if (!updated) {
      throw new NotFoundError('Ticket not found');
    }

    this.publisher.ticketUpdated(actor.organizationId, updated);
    return updated;
  }

  async addComment(
    actor: AuthContext,
    ticketId: string,
    input: CreateCommentInput,
  ): Promise<CommentDto> {
    const current = await this.ticketRepo.findStateById(actor.organizationId, ticketId);
    if (!current) {
      throw new NotFoundError('Ticket not found');
    }

    assertCanAddComment(actor.role, current.status);

    const markFirstResponse = actor.role === 'admin' || actor.role === 'agent';
    const result = await this.ticketRepo.addCommentAndRecordFirstResponse({
      organizationId: actor.organizationId,
      ticketId,
      authorId: actor.userId,
      body: input.body,
      markFirstResponse,
    });

    if (!result) {
      throw new NotFoundError('Ticket not found');
    }

    this.publisher.commentCreated(actor.organizationId, ticketId, result.comment);
    this.publisher.ticketUpdated(actor.organizationId, result.ticket);
    return result.comment;
  }

  private async assertActiveOrgMember(
    organizationId: string,
    memberId: string,
  ): Promise<void> {
    const member = await this.memberRepo.findActiveById(organizationId, memberId);
    if (!member) {
      throw new BadRequestError('Assignee must be an active member of your organization');
    }
  }
}
