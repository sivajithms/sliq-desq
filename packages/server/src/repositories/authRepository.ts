import type pg from 'pg';
import type { OrganizationDto, Role, UserDto } from '@sliqdesk/shared';
import { withTransaction } from '../db/pool.js';
import type {
  AuthRepository,
  ResolvedSessionRecord,
  UserWithPasswordRecord,
} from './types.js';

interface UserOrgRow {
  user_id: string;
  organization_id: string;
  user_name: string;
  user_email: string;
  user_role: Role;
  user_removed_at: Date | null;
  user_created_at: Date;
  password_hash: string;
  org_name: string;
  org_slug: string;
  session_id?: string;
}

function mapUserAndOrg(row: UserOrgRow): {
  user: UserDto;
  organization: OrganizationDto;
} {
  return {
    user: {
      id: row.user_id,
      organizationId: row.organization_id,
      name: row.user_name,
      email: row.user_email,
      role: row.user_role,
      isActive: row.user_removed_at === null,
      createdAt: row.user_created_at.toISOString(),
    },
    organization: {
      id: row.organization_id,
      name: row.org_name,
      slug: row.org_slug,
    },
  };
}

export class PgAuthRepository implements AuthRepository {
  constructor(private readonly pool: pg.Pool) {}

  async createOrganizationWithAdmin(params: {
    organizationName: string;
    organizationSlug: string;
    name: string;
    email: string;
    passwordHash: string;
  }): Promise<{ user: UserDto; organization: OrganizationDto }> {
    return withTransaction(this.pool, async (client) => {
      const orgResult = await client.query<{
        id: string;
        name: string;
        slug: string;
      }>(
        `INSERT INTO organizations (name, slug)
         VALUES ($1, $2)
         RETURNING id, name, slug`,
        [params.organizationName, params.organizationSlug],
      );
      const org = orgResult.rows[0]!;

      const userResult = await client.query<{
        id: string;
        organization_id: string;
        name: string;
        email: string;
        role: Role;
        removed_at: Date | null;
        created_at: Date;
      }>(
        `INSERT INTO users (organization_id, name, email, password_hash, role)
         VALUES ($1, $2, $3, $4, 'admin')
         RETURNING id, organization_id, name, email, role, removed_at, created_at`,
        [org.id, params.name, params.email, params.passwordHash],
      );
      const user = userResult.rows[0]!;

      return {
        organization: org,
        user: {
          id: user.id,
          organizationId: user.organization_id,
          name: user.name,
          email: user.email,
          role: user.role,
          isActive: user.removed_at === null,
          createdAt: user.created_at.toISOString(),
        },
      };
    });
  }

  async findActiveUserByEmail(email: string): Promise<UserWithPasswordRecord | null> {
    const result = await this.pool.query<UserOrgRow>(
      `SELECT
         u.id AS user_id,
         u.organization_id,
         u.name AS user_name,
         u.email AS user_email,
         u.role AS user_role,
         u.removed_at AS user_removed_at,
         u.created_at AS user_created_at,
         u.password_hash,
         o.name AS org_name,
         o.slug AS org_slug
       FROM users u
       INNER JOIN organizations o ON o.id = u.organization_id
       WHERE LOWER(u.email) = LOWER($1)
         AND u.removed_at IS NULL`,
      [email],
    );

    const row = result.rows[0];
    if (!row) {
      return null;
    }

    return {
      ...mapUserAndOrg(row),
      passwordHash: row.password_hash,
    };
  }

  async createSession(params: {
    organizationId: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<{ id: string }> {
    const result = await this.pool.query<{ id: string }>(
      `INSERT INTO sessions (organization_id, user_id, token_hash, expires_at)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [params.organizationId, params.userId, params.tokenHash, params.expiresAt],
    );
    return result.rows[0]!;
  }

  async findActiveSessionByTokenHash(
    tokenHash: string,
  ): Promise<ResolvedSessionRecord | null> {
    const result = await this.pool.query<UserOrgRow>(
      `SELECT
         s.id AS session_id,
         u.id AS user_id,
         u.organization_id,
         u.name AS user_name,
         u.email AS user_email,
         u.role AS user_role,
         u.removed_at AS user_removed_at,
         u.created_at AS user_created_at,
         u.password_hash,
         o.name AS org_name,
         o.slug AS org_slug
       FROM sessions s
       INNER JOIN users u
         ON u.id = s.user_id AND u.organization_id = s.organization_id
       INNER JOIN organizations o ON o.id = u.organization_id
       WHERE s.token_hash = $1
         AND s.expires_at > NOW()
         AND u.removed_at IS NULL`,
      [tokenHash],
    );

    const row = result.rows[0];
    if (!row || !row.session_id) {
      return null;
    }

    return {
      sessionId: row.session_id,
      ...mapUserAndOrg(row),
    };
  }

  async deleteSessionById(sessionId: string): Promise<void> {
    await this.pool.query('DELETE FROM sessions WHERE id = $1', [sessionId]);
  }
}
