import type pg from 'pg';
import type {
  CommentDto,
  PaginatedResponse,
  Role,
  TicketDto,
  TicketFilterQuery,
  TicketPriority,
  TicketStatus,
  UserSummaryDto,
} from '@sliqdesk/shared';
import { withTransaction } from '../db/pool.js';
import type { TicketRecordState, TicketRepository } from './types.js';

interface TicketRow {
  id: string;
  organization_id: string;
  title: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  comment_count: number;
  first_agent_response_at: Date | null;
  sla_due_at: Date | null;
  sla_overdue_at: Date | null;
  created_at: Date;
  updated_at: Date;
  creator_id: string;
  creator_name: string;
  creator_email: string;
  creator_role: Role;
  creator_removed_at: Date | null;
  assignee_id: string | null;
  assignee_name: string | null;
  assignee_email: string | null;
  assignee_role: Role | null;
  assignee_removed_at: Date | null;
}

interface CommentRow {
  id: string;
  ticket_id: string;
  body: string;
  created_at: Date;
  author_id: string;
  author_name: string;
  author_email: string;
  author_role: Role;
  author_removed_at: Date | null;
}

const TICKET_SELECT = `
  SELECT
    t.id,
    t.organization_id,
    t.title,
    t.description,
    t.status,
    t.priority,
    (
      SELECT COUNT(*)::int
      FROM comments c
      WHERE c.organization_id = t.organization_id
        AND c.ticket_id = t.id
    ) AS comment_count,
    t.first_agent_response_at,
    t.sla_due_at,
    t.sla_overdue_at,
    t.created_at,
    t.updated_at,
    creator.id AS creator_id,
    creator.name AS creator_name,
    creator.email AS creator_email,
    creator.role AS creator_role,
    creator.removed_at AS creator_removed_at,
    assignee.id AS assignee_id,
    assignee.name AS assignee_name,
    assignee.email AS assignee_email,
    assignee.role AS assignee_role,
    assignee.removed_at AS assignee_removed_at
  FROM tickets t
  INNER JOIN users creator
    ON creator.organization_id = t.organization_id
   AND creator.id = t.created_by
  LEFT JOIN users assignee
    ON assignee.organization_id = t.organization_id
   AND assignee.id = t.assignee_id
`;

function mapUserSummary(
  id: string,
  name: string,
  email: string,
  role: Role,
  removedAt: Date | null,
): UserSummaryDto {
  return { id, name, email, role, isActive: removedAt === null };
}

function mapTicket(row: TicketRow): TicketDto {
  return {
    id: row.id,
    organizationId: row.organization_id,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    assignee:
      row.assignee_id && row.assignee_name && row.assignee_email && row.assignee_role
        ? mapUserSummary(
            row.assignee_id,
            row.assignee_name,
            row.assignee_email,
            row.assignee_role,
            row.assignee_removed_at,
          )
        : null,
    createdBy: mapUserSummary(
      row.creator_id,
      row.creator_name,
      row.creator_email,
      row.creator_role,
      row.creator_removed_at,
    ),
    commentCount: row.comment_count,
    firstAgentResponseAt: row.first_agent_response_at?.toISOString() ?? null,
    slaDueAt: row.sla_due_at?.toISOString() ?? null,
    slaOverdueAt: row.sla_overdue_at?.toISOString() ?? null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function mapComment(row: CommentRow): CommentDto {
  return {
    id: row.id,
    ticketId: row.ticket_id,
    author: mapUserSummary(
      row.author_id,
      row.author_name,
      row.author_email,
      row.author_role,
      row.author_removed_at,
    ),
    body: row.body,
    createdAt: row.created_at.toISOString(),
  };
}

export class PgTicketRepository implements TicketRepository {
  constructor(private readonly pool: pg.Pool) {}

  async list(
    organizationId: string,
    filters: TicketFilterQuery,
  ): Promise<PaginatedResponse<TicketDto>> {
    const conditions: string[] = ['t.organization_id = $1'];
    const values: unknown[] = [organizationId];

    if (filters.status) {
      values.push(filters.status);
      conditions.push(`t.status = $${values.length}`);
    }
    if (filters.priority) {
      values.push(filters.priority);
      conditions.push(`t.priority = $${values.length}`);
    }
    if (filters.assigneeId === 'unassigned') {
      conditions.push('t.assignee_id IS NULL');
    } else if (filters.assigneeId) {
      values.push(filters.assigneeId);
      conditions.push(`t.assignee_id = $${values.length}`);
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;

    const countResult = await this.pool.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM tickets t ${whereClause}`,
      values,
    );
    const total = countResult.rows[0]?.total ?? 0;

    const offset = (filters.page - 1) * filters.limit;
    const itemValues = [...values, filters.limit, offset];
    const itemsResult = await this.pool.query<TicketRow>(
      `${TICKET_SELECT}
       ${whereClause}
       ORDER BY t.created_at DESC
       LIMIT $${itemValues.length - 1} OFFSET $${itemValues.length}`,
      itemValues,
    );

    return {
      items: itemsResult.rows.map(mapTicket),
      total,
      page: filters.page,
      limit: filters.limit,
      totalPages: Math.max(1, Math.ceil(total / filters.limit)),
    };
  }

  async findById(organizationId: string, ticketId: string): Promise<TicketDto | null> {
    const result = await this.pool.query<TicketRow>(
      `${TICKET_SELECT}
       WHERE t.organization_id = $1 AND t.id = $2`,
      [organizationId, ticketId],
    );
    const row = result.rows[0];
    return row ? mapTicket(row) : null;
  }

  async findStateById(
    organizationId: string,
    ticketId: string,
  ): Promise<TicketRecordState | null> {
    const result = await this.pool.query<{
      id: string;
      organization_id: string;
      status: TicketStatus;
      priority: TicketPriority;
      assignee_id: string | null;
      first_agent_response_at: Date | null;
      sla_due_at: Date | null;
      sla_overdue_at: Date | null;
      created_at: Date;
    }>(
      `SELECT
         id, organization_id, status, priority, assignee_id,
         first_agent_response_at, sla_due_at, sla_overdue_at, created_at
       FROM tickets
       WHERE organization_id = $1 AND id = $2`,
      [organizationId, ticketId],
    );
    const row = result.rows[0];
    if (!row) {
      return null;
    }

    return {
      id: row.id,
      organizationId: row.organization_id,
      status: row.status,
      priority: row.priority,
      assigneeId: row.assignee_id,
      firstAgentResponseAt: row.first_agent_response_at,
      slaDueAt: row.sla_due_at,
      slaOverdueAt: row.sla_overdue_at,
      createdAt: row.created_at,
    };
  }

  async listComments(organizationId: string, ticketId: string): Promise<CommentDto[]> {
    const result = await this.pool.query<CommentRow>(
      `SELECT
         c.id,
         c.ticket_id,
         c.body,
         c.created_at,
         u.id AS author_id,
         u.name AS author_name,
         u.email AS author_email,
         u.role AS author_role,
         u.removed_at AS author_removed_at
       FROM comments c
       INNER JOIN users u
         ON u.organization_id = c.organization_id
        AND u.id = c.author_id
       WHERE c.organization_id = $1 AND c.ticket_id = $2
       ORDER BY c.created_at ASC`,
      [organizationId, ticketId],
    );
    return result.rows.map(mapComment);
  }

  async create(params: {
    organizationId: string;
    title: string;
    description: string;
    priority: TicketPriority;
    assigneeId: string | null;
    createdBy: string;
    slaDueAt: Date | null;
  }): Promise<TicketDto> {
    const insertResult = await this.pool.query<{ id: string }>(
      `INSERT INTO tickets (
         organization_id, title, description, priority,
         assignee_id, created_by, sla_due_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [
        params.organizationId,
        params.title,
        params.description,
        params.priority,
        params.assigneeId,
        params.createdBy,
        params.slaDueAt,
      ],
    );
    const created = await this.findById(params.organizationId, insertResult.rows[0]!.id);
    return created!;
  }

  async update(params: {
    organizationId: string;
    ticketId: string;
    status?: TicketStatus;
    priority?: TicketPriority;
    assigneeId?: string | null;
    slaDueAt?: Date | null;
    slaOverdueAt?: Date | null;
  }): Promise<TicketDto | null> {
    const updates: string[] = ['updated_at = NOW()'];
    const values: unknown[] = [params.organizationId, params.ticketId];

    if (params.status !== undefined) {
      values.push(params.status);
      updates.push(`status = $${values.length}`);
    }
    if (params.priority !== undefined) {
      values.push(params.priority);
      updates.push(`priority = $${values.length}`);
    }
    if (params.assigneeId !== undefined) {
      values.push(params.assigneeId);
      updates.push(`assignee_id = $${values.length}`);
    }
    if (params.slaDueAt !== undefined) {
      values.push(params.slaDueAt);
      updates.push(`sla_due_at = $${values.length}`);
    }
    if (params.slaOverdueAt !== undefined) {
      values.push(params.slaOverdueAt);
      updates.push(`sla_overdue_at = $${values.length}`);
    }

    const result = await this.pool.query<{ id: string }>(
      `UPDATE tickets
       SET ${updates.join(', ')}
       WHERE organization_id = $1 AND id = $2
       RETURNING id`,
      values,
    );

    if (result.rows.length === 0) {
      return null;
    }
    return this.findById(params.organizationId, params.ticketId);
  }

  async addCommentAndRecordFirstResponse(params: {
    organizationId: string;
    ticketId: string;
    authorId: string;
    body: string;
    markFirstResponse: boolean;
  }): Promise<{ comment: CommentDto; ticket: TicketDto } | null> {
    return withTransaction(this.pool, async (client) => {
      const insertComment = await client.query<{ id: string }>(
        `INSERT INTO comments (organization_id, ticket_id, author_id, body)
         VALUES ($1, $2, $3, $4)
         RETURNING id`,
        [params.organizationId, params.ticketId, params.authorId, params.body],
      );

      if (params.markFirstResponse) {
        await client.query(
          `UPDATE tickets
           SET first_agent_response_at = COALESCE(first_agent_response_at, NOW()),
               updated_at = NOW()
           WHERE organization_id = $1 AND id = $2`,
          [params.organizationId, params.ticketId],
        );
      } else {
        await client.query(
          `UPDATE tickets
           SET updated_at = NOW()
           WHERE organization_id = $1 AND id = $2`,
          [params.organizationId, params.ticketId],
        );
      }

      const commentResult = await client.query<CommentRow>(
        `SELECT
           c.id,
           c.ticket_id,
           c.body,
           c.created_at,
           u.id AS author_id,
           u.name AS author_name,
           u.email AS author_email,
           u.role AS author_role,
           u.removed_at AS author_removed_at
         FROM comments c
         INNER JOIN users u
           ON u.organization_id = c.organization_id
          AND u.id = c.author_id
         WHERE c.organization_id = $1 AND c.id = $2`,
        [params.organizationId, insertComment.rows[0]!.id],
      );

      const ticketResult = await client.query<TicketRow>(
        `${TICKET_SELECT}
         WHERE t.organization_id = $1 AND t.id = $2`,
        [params.organizationId, params.ticketId],
      );

      const commentRow = commentResult.rows[0];
      const ticketRow = ticketResult.rows[0];
      if (!commentRow || !ticketRow) {
        return null;
      }

      return {
        comment: mapComment(commentRow),
        ticket: mapTicket(ticketRow),
      };
    });
  }
}
