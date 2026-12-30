import type pg from 'pg';
import type { MemberDto, Role } from '@sliqdesk/shared';
import { withTransaction } from '../db/pool.js';
import type { MemberRemovalResult, MemberRepository, RoleUpdateResult } from './types.js';

interface MemberRow {
  id: string;
  organization_id: string;
  name: string;
  email: string;
  role: Role;
  removed_at: Date | null;
  created_at: Date;
}

function mapMember(row: MemberRow): MemberDto {
  return {
    id: row.id,
    organizationId: row.organization_id,
    name: row.name,
    email: row.email,
    role: row.role,
    isActive: row.removed_at === null,
    createdAt: row.created_at.toISOString(),
  };
}

export class PgMemberRepository implements MemberRepository {
  constructor(private readonly pool: pg.Pool) {}

  async listByOrg(organizationId: string): Promise<MemberDto[]> {
    const result = await this.pool.query<MemberRow>(
      `SELECT id, organization_id, name, email, role, removed_at, created_at
       FROM users
       WHERE organization_id = $1 AND removed_at IS NULL
       ORDER BY created_at ASC`,
      [organizationId],
    );
    return result.rows.map(mapMember);
  }

  async findActiveById(
    organizationId: string,
    memberId: string,
  ): Promise<MemberDto | null> {
    const result = await this.pool.query<MemberRow>(
      `SELECT id, organization_id, name, email, role, removed_at, created_at
       FROM users
       WHERE organization_id = $1 AND id = $2 AND removed_at IS NULL`,
      [organizationId, memberId],
    );
    const row = result.rows[0];
    return row ? mapMember(row) : null;
  }

  async createMember(params: {
    organizationId: string;
    name: string;
    email: string;
    role: Role;
    passwordHash: string;
  }): Promise<MemberDto> {
    const result = await this.pool.query<MemberRow>(
      `INSERT INTO users (organization_id, name, email, password_hash, role)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, organization_id, name, email, role, removed_at, created_at`,
      [
        params.organizationId,
        params.name,
        params.email,
        params.passwordHash,
        params.role,
      ],
    );
    return mapMember(result.rows[0]!);
  }

  async updateRole(params: {
    organizationId: string;
    memberId: string;
    role: Role;
  }): Promise<RoleUpdateResult> {
    return withTransaction(this.pool, async (client) => {
      // Lock all active admins in this org to prevent concurrent demotion of the last admin
      const adminsResult = await client.query<{ id: string }>(
        `SELECT id FROM users
         WHERE organization_id = $1 AND role = 'admin' AND removed_at IS NULL
         FOR UPDATE`,
        [params.organizationId],
      );

      const targetResult = await client.query<MemberRow>(
        `SELECT id, organization_id, name, email, role, removed_at, created_at
         FROM users
         WHERE organization_id = $1 AND id = $2 AND removed_at IS NULL
         FOR UPDATE`,
        [params.organizationId, params.memberId],
      );

      const target = targetResult.rows[0];
      if (!target) {
        return { status: 'not_found' };
      }

      if (
        target.role === 'admin' &&
        params.role !== 'admin' &&
        adminsResult.rows.length <= 1
      ) {
        return { status: 'last_admin' };
      }

      const updated = await client.query<MemberRow>(
        `UPDATE users
         SET role = $3
         WHERE organization_id = $1 AND id = $2
         RETURNING id, organization_id, name, email, role, removed_at, created_at`,
        [params.organizationId, params.memberId, params.role],
      );

      return { status: 'updated', member: mapMember(updated.rows[0]!) };
    });
  }

  async removeMember(params: {
    organizationId: string;
    memberId: string;
  }): Promise<MemberRemovalResult> {
    return withTransaction(this.pool, async (client) => {
      const adminsResult = await client.query<{ id: string }>(
        `SELECT id FROM users
         WHERE organization_id = $1 AND role = 'admin' AND removed_at IS NULL
         FOR UPDATE`,
        [params.organizationId],
      );

      const targetResult = await client.query<{ id: string; role: Role }>(
        `SELECT id, role
         FROM users
         WHERE organization_id = $1 AND id = $2 AND removed_at IS NULL
         FOR UPDATE`,
        [params.organizationId, params.memberId],
      );

      const target = targetResult.rows[0];
      if (!target) {
        return { status: 'not_found' };
      }

      if (target.role === 'admin' && adminsResult.rows.length <= 1) {
        return { status: 'last_admin' };
      }

      await client.query(
        `UPDATE users SET removed_at = NOW()
         WHERE organization_id = $1 AND id = $2`,
        [params.organizationId, params.memberId],
      );

      // Immediately revoke sessions and unassign active (non-closed) tickets
      await client.query(
        `DELETE FROM sessions
         WHERE organization_id = $1 AND user_id = $2`,
        [params.organizationId, params.memberId],
      );

      await client.query(
        `UPDATE tickets
         SET assignee_id = NULL, updated_at = NOW()
         WHERE organization_id = $1 AND assignee_id = $2 AND status <> 'closed'`,
        [params.organizationId, params.memberId],
      );

      return { status: 'removed', memberId: params.memberId };
    });
  }
}
