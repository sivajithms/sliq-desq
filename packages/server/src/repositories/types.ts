import type {
  CommentDto,
  MemberDto,
  OrganizationDto,
  PaginatedResponse,
  Role,
  SlaOverduePayload,
  TicketDto,
  TicketFilterQuery,
  TicketPriority,
  TicketStatus,
  UserDto,
} from '@sliqdesk/shared';

export interface AuthContext {
  sessionId: string;
  userId: string;
  organizationId: string;
  role: Role;
  name: string;
  email: string;
}

export interface UserWithPasswordRecord {
  user: UserDto;
  organization: OrganizationDto;
  passwordHash: string;
}

export interface ResolvedSessionRecord {
  sessionId: string;
  user: UserDto;
  organization: OrganizationDto;
}

export interface AuthRepository {
  createOrganizationWithAdmin(params: {
    organizationName: string;
    organizationSlug: string;
    name: string;
    email: string;
    passwordHash: string;
  }): Promise<{ user: UserDto; organization: OrganizationDto }>;

  findActiveUserByEmail(email: string): Promise<UserWithPasswordRecord | null>;

  createSession(params: {
    organizationId: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<{ id: string }>;

  findActiveSessionByTokenHash(tokenHash: string): Promise<ResolvedSessionRecord | null>;

  deleteSessionById(sessionId: string): Promise<void>;
}

export type RoleUpdateResult =
  | { status: 'updated'; member: MemberDto }
  | { status: 'not_found' }
  | { status: 'last_admin' };

export type MemberRemovalResult =
  | { status: 'removed'; memberId: string }
  | { status: 'not_found' }
  | { status: 'last_admin' };

export interface MemberRepository {
  listByOrg(organizationId: string): Promise<MemberDto[]>;

  findActiveById(organizationId: string, memberId: string): Promise<MemberDto | null>;

  createMember(params: {
    organizationId: string;
    name: string;
    email: string;
    role: Role;
    passwordHash: string;
  }): Promise<MemberDto>;

  updateRole(params: {
    organizationId: string;
    memberId: string;
    role: Role;
  }): Promise<RoleUpdateResult>;

  removeMember(params: {
    organizationId: string;
    memberId: string;
  }): Promise<MemberRemovalResult>;
}

export interface TicketRecordState {
  id: string;
  organizationId: string;
  status: TicketStatus;
  priority: TicketPriority;
  assigneeId: string | null;
  firstAgentResponseAt: Date | null;
  slaDueAt: Date | null;
  slaOverdueAt: Date | null;
  createdAt: Date;
}

export interface TicketRepository {
  list(
    organizationId: string,
    filters: TicketFilterQuery,
  ): Promise<PaginatedResponse<TicketDto>>;

  findById(organizationId: string, ticketId: string): Promise<TicketDto | null>;

  findStateById(
    organizationId: string,
    ticketId: string,
  ): Promise<TicketRecordState | null>;

  listComments(organizationId: string, ticketId: string): Promise<CommentDto[]>;

  create(params: {
    organizationId: string;
    title: string;
    description: string;
    priority: TicketPriority;
    assigneeId: string | null;
    createdBy: string;
    slaDueAt: Date | null;
  }): Promise<TicketDto>;

  update(params: {
    organizationId: string;
    ticketId: string;
    status?: TicketStatus;
    priority?: TicketPriority;
    assigneeId?: string | null;
    slaDueAt?: Date | null;
    slaOverdueAt?: Date | null;
  }): Promise<TicketDto | null>;

  addCommentAndRecordFirstResponse(params: {
    organizationId: string;
    ticketId: string;
    authorId: string;
    body: string;
    markFirstResponse: boolean;
  }): Promise<{ comment: CommentDto; ticket: TicketDto } | null>;
}

export interface SlaRepository {
  flagAndNotifyOverdueTickets(batchSize: number): Promise<SlaOverduePayload[]>;
}
