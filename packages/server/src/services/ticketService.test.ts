import { describe, expect, it, vi } from 'vitest';
import type { TicketDto } from '@sliqdesk/shared';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../domain/errors.js';
import type { RealtimePublisher } from '../realtime/types.js';
import type {
  AuthContext,
  MemberRepository,
  TicketRecordState,
  TicketRepository,
} from '../repositories/types.js';
import { TicketService } from './ticketService.js';

const fixedNow = new Date('2026-01-01T12:00:00.000Z');
const slaConfig = { highMinutes: 2, urgentMinutes: 1 };

const adminActor: AuthContext = {
  sessionId: 's-1',
  userId: 'u-admin',
  organizationId: 'org-1',
  role: 'admin',
  name: 'Alice',
  email: 'admin@acme.test',
};

const agentActor: AuthContext = { ...adminActor, userId: 'u-agent', role: 'agent' };
const viewerActor: AuthContext = { ...adminActor, userId: 'u-viewer', role: 'viewer' };

function makeTicketDto(overrides: Partial<TicketDto> = {}): TicketDto {
  return {
    id: 't-1',
    organizationId: 'org-1',
    title: 'Sample ticket',
    description: 'Details',
    status: 'open',
    priority: 'high',
    assignee: null,
    createdBy: {
      id: 'u-admin',
      name: 'Alice',
      email: 'admin@acme.test',
      role: 'admin',
      isActive: true,
    },
    commentCount: 0,
    firstAgentResponseAt: null,
    slaDueAt: '2026-01-01T12:02:00.000Z',
    slaOverdueAt: null,
    createdAt: fixedNow.toISOString(),
    updatedAt: fixedNow.toISOString(),
    ...overrides,
  };
}

function createPublisher(): RealtimePublisher {
  return {
    ticketCreated: vi.fn(),
    ticketUpdated: vi.fn(),
    commentCreated: vi.fn(),
    slaOverdue: vi.fn(),
    memberChanged: vi.fn(),
    revokeUserSessions: vi.fn(),
  };
}

function createRepos(
  ticketOverrides: Partial<TicketRepository> = {},
  memberOverrides: Partial<MemberRepository> = {},
) {
  const ticketRepo: TicketRepository = {
    list: vi.fn(),
    findById: vi.fn().mockResolvedValue(null),
    findStateById: vi.fn().mockResolvedValue(null),
    listComments: vi.fn().mockResolvedValue([]),
    create: vi.fn().mockResolvedValue(makeTicketDto()),
    update: vi.fn().mockResolvedValue(makeTicketDto()),
    addCommentAndRecordFirstResponse: vi.fn(),
    ...ticketOverrides,
  };

  const memberRepo: MemberRepository = {
    listByOrg: vi.fn().mockResolvedValue([]),
    findActiveById: vi.fn().mockResolvedValue(null),
    createMember: vi.fn(),
    updateRole: vi.fn(),
    removeMember: vi.fn(),
    ...memberOverrides,
  };

  return { ticketRepo, memberRepo };
}

describe('services/ticketService', () => {
  it('returns 404 when viewing a ticket from another organization', async () => {
    const { ticketRepo, memberRepo } = createRepos();
    const service = new TicketService(
      ticketRepo,
      memberRepo,
      createPublisher(),
      slaConfig,
      () => fixedNow,
    );

    await expect(service.getTicketDetail(adminActor, 'other-org-ticket')).rejects.toThrow(
      NotFoundError,
    );
    expect(ticketRepo.findById).toHaveBeenCalledWith('org-1', 'other-org-ticket');
  });

  it('rejects viewer ticket creation and sets SLA due time for urgent ticket', async () => {
    const { ticketRepo, memberRepo } = createRepos();
    const publisher = createPublisher();
    const service = new TicketService(
      ticketRepo,
      memberRepo,
      publisher,
      slaConfig,
      () => fixedNow,
    );

    await expect(
      service.createTicket(viewerActor, {
        title: 'Nope',
        description: 'Blocked',
        priority: 'medium',
      }),
    ).rejects.toThrow(ForbiddenError);

    await service.createTicket(agentActor, {
      title: 'Outage',
      description: 'API down',
      priority: 'urgent',
    });

    expect(ticketRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: 'org-1',
        priority: 'urgent',
        slaDueAt: new Date('2026-01-01T12:01:00.000Z'),
      }),
    );
    expect(publisher.ticketCreated).toHaveBeenCalledWith('org-1', expect.any(Object));
  });

  it('rejects assigning a ticket to a user outside the organization', async () => {
    const { ticketRepo, memberRepo } = createRepos();
    const service = new TicketService(
      ticketRepo,
      memberRepo,
      createPublisher(),
      slaConfig,
      () => fixedNow,
    );

    await expect(
      service.createTicket(adminActor, {
        title: 'Cross org test',
        description: 'Should fail',
        priority: 'high',
        assigneeId: 'other-org-user',
      }),
    ).rejects.toThrow(BadRequestError);
    expect(memberRepo.findActiveById).toHaveBeenCalledWith('org-1', 'other-org-user');
  });

  it('blocks agents from updating tickets assigned to another user', async () => {
    const state: TicketRecordState = {
      id: 't-1',
      organizationId: 'org-1',
      status: 'open',
      priority: 'medium',
      assigneeId: 'another-agent',
      firstAgentResponseAt: null,
      slaDueAt: null,
      slaOverdueAt: null,
      createdAt: fixedNow,
    };
    const { ticketRepo, memberRepo } = createRepos({
      findStateById: vi.fn().mockResolvedValue(state),
    });
    const service = new TicketService(
      ticketRepo,
      memberRepo,
      createPublisher(),
      slaConfig,
      () => fixedNow,
    );

    await expect(
      service.updateTicket(agentActor, 't-1', { status: 'in_progress' }),
    ).rejects.toThrow(ForbiddenError);
  });

  it('blocks edits and comments on closed tickets and invalid transitions', async () => {
    const closedState: TicketRecordState = {
      id: 't-1',
      organizationId: 'org-1',
      status: 'closed',
      priority: 'high',
      assigneeId: null,
      firstAgentResponseAt: fixedNow,
      slaDueAt: null,
      slaOverdueAt: null,
      createdAt: fixedNow,
    };
    const resolvedState: TicketRecordState = { ...closedState, status: 'resolved' };

    const { ticketRepo, memberRepo } = createRepos({
      findStateById: vi
        .fn()
        .mockResolvedValueOnce(closedState)
        .mockResolvedValueOnce(closedState)
        .mockResolvedValueOnce(resolvedState),
    });
    const service = new TicketService(
      ticketRepo,
      memberRepo,
      createPublisher(),
      slaConfig,
      () => fixedNow,
    );

    await expect(
      service.updateTicket(adminActor, 't-1', { priority: 'low' }),
    ).rejects.toThrow(ConflictError);
    await expect(
      service.addComment(adminActor, 't-1', { body: 'Late reply' }),
    ).rejects.toThrow(ConflictError);
    await expect(
      service.updateTicket(adminActor, 't-1', { status: 'open' }),
    ).rejects.toThrow(ConflictError);
  });

  it('records first response and emits real-time events when an agent comments', async () => {
    const state: TicketRecordState = {
      id: 't-1',
      organizationId: 'org-1',
      status: 'open',
      priority: 'urgent',
      assigneeId: 'u-agent',
      firstAgentResponseAt: null,
      slaDueAt: new Date('2026-01-01T12:01:00.000Z'),
      slaOverdueAt: null,
      createdAt: fixedNow,
    };
    const comment = {
      id: 'c-1',
      ticketId: 't-1',
      author: {
        id: 'u-agent',
        name: 'Adam',
        email: 'agent@acme.test',
        role: 'agent' as const,
        isActive: true,
      },
      body: 'Looking into this now.',
      createdAt: fixedNow.toISOString(),
    };
    const updatedTicket = makeTicketDto({
      firstAgentResponseAt: fixedNow.toISOString(),
      commentCount: 1,
    });

    const { ticketRepo, memberRepo } = createRepos({
      findStateById: vi.fn().mockResolvedValue(state),
      addCommentAndRecordFirstResponse: vi
        .fn()
        .mockResolvedValue({ comment, ticket: updatedTicket }),
    });
    const publisher = createPublisher();
    const service = new TicketService(
      ticketRepo,
      memberRepo,
      publisher,
      slaConfig,
      () => fixedNow,
    );

    const created = await service.addComment(agentActor, 't-1', {
      body: 'Looking into this now.',
    });

    expect(created).toEqual(comment);
    expect(ticketRepo.addCommentAndRecordFirstResponse).toHaveBeenCalledWith({
      organizationId: 'org-1',
      ticketId: 't-1',
      authorId: 'u-agent',
      body: 'Looking into this now.',
      markFirstResponse: true,
    });
    expect(publisher.commentCreated).toHaveBeenCalledWith('org-1', 't-1', comment);
    expect(publisher.ticketUpdated).toHaveBeenCalledWith('org-1', updatedTicket);
  });
});
