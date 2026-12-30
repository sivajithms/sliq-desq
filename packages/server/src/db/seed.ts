import bcrypt from 'bcryptjs';
import type pg from 'pg';
import type { Role, TicketPriority, TicketStatus } from '@sliqdesk/shared';
import { withTransaction } from './pool.js';

interface SeedUser {
  name: string;
  email: string;
  role: Role;
}

interface SeedTicket {
  title: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  createdByEmail: string;
  assigneeEmail: string | null;
  comments?: Array<{ authorEmail: string; body: string }>;
  minutesUntilSlaDue?: number;
}

interface SeedOrg {
  name: string;
  slug: string;
  users: SeedUser[];
  tickets: SeedTicket[];
}

const SEED_ORGS: readonly SeedOrg[] = [
  {
    name: 'Acme Corp',
    slug: 'acme-support',
    users: [
      { name: 'Alice Admin', email: 'admin@acme.test', role: 'admin' },
      { name: 'Adam Agent', email: 'agent@acme.test', role: 'agent' },
      { name: 'Vera Viewer', email: 'viewer@acme.test', role: 'viewer' },
    ],
    tickets: [
      {
        title: 'SSO login redirects to blank page',
        description:
          'Users signing in via Okta intermittently land on a blank screen after callback.',
        status: 'open',
        priority: 'urgent',
        createdByEmail: 'admin@acme.test',
        assigneeEmail: 'agent@acme.test',
        minutesUntilSlaDue: 1,
      },
      {
        title: 'Invoice PDF download missing tax ID',
        description:
          'Monthly PDF receipts omit our VAT registration number in the footer.',
        status: 'in_progress',
        priority: 'high',
        createdByEmail: 'agent@acme.test',
        assigneeEmail: 'agent@acme.test',
        comments: [
          {
            authorEmail: 'agent@acme.test',
            body: 'Investigating the invoice template renderer now.',
          },
        ],
      },
      {
        title: 'Add CSV export for ticket summary',
        description: 'Would love a button to export weekly ticket counts as CSV.',
        status: 'open',
        priority: 'medium',
        createdByEmail: 'admin@acme.test',
        assigneeEmail: null,
      },
      {
        title: 'Typo in onboarding email subject',
        description: 'Subject reads "Welcom to Acme" instead of "Welcome to Acme".',
        status: 'closed',
        priority: 'low',
        createdByEmail: 'agent@acme.test',
        assigneeEmail: 'admin@acme.test',
        comments: [
          {
            authorEmail: 'admin@acme.test',
            body: 'Fixed template copy and verified delivery. Closing ticket.',
          },
        ],
      },
    ],
  },
  {
    name: 'Globex Inc',
    slug: 'globex-help',
    users: [
      { name: 'Grace Admin', email: 'admin@globex.test', role: 'admin' },
      { name: 'Gavin Agent', email: 'agent@globex.test', role: 'agent' },
      { name: 'Victor Viewer', email: 'viewer@globex.test', role: 'viewer' },
    ],
    tickets: [
      {
        title: 'API webhook retries failing with 429',
        description: 'Webhook receiver hits rate limits during end-of-day batch sync.',
        status: 'open',
        priority: 'high',
        createdByEmail: 'admin@globex.test',
        assigneeEmail: null,
        minutesUntilSlaDue: 2,
      },
      {
        title: 'Clarify seat billing proration',
        description:
          'Customer asked whether mid-cycle role upgrades are prorated automatically.',
        status: 'resolved',
        priority: 'medium',
        createdByEmail: 'agent@globex.test',
        assigneeEmail: 'agent@globex.test',
        comments: [
          {
            authorEmail: 'agent@globex.test',
            body: 'Confirmed proration applies daily on the next invoice.',
          },
        ],
      },
      {
        title: 'Dark mode request for dashboard',
        description: 'Low-priority customer enhancement request.',
        status: 'open',
        priority: 'low',
        createdByEmail: 'admin@globex.test',
        assigneeEmail: 'agent@globex.test',
      },
    ],
  },
];

export async function runSeed(pool: pg.Pool, defaultPassword: string): Promise<void> {
  const passwordHash = await bcrypt.hash(defaultPassword, 10);

  await withTransaction(pool, async (client) => {
    for (const org of SEED_ORGS) {
      const existing = await client.query<{ id: string }>(
        'SELECT id FROM organizations WHERE slug = $1',
        [org.slug],
      );
      if (existing.rows.length > 0) {
        continue;
      }

      const orgRes = await client.query<{ id: string }>(
        `INSERT INTO organizations (name, slug)
         VALUES ($1, $2)
         RETURNING id`,
        [org.name, org.slug],
      );
      const organizationId = orgRes.rows[0]!.id;

      const userIdByEmail = new Map<string, string>();
      for (const user of org.users) {
        const userRes = await client.query<{ id: string }>(
          `INSERT INTO users (organization_id, name, email, password_hash, role)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id`,
          [organizationId, user.name, user.email.toLowerCase(), passwordHash, user.role],
        );
        userIdByEmail.set(user.email, userRes.rows[0]!.id);
      }

      for (const ticket of org.tickets) {
        const createdBy = userIdByEmail.get(ticket.createdByEmail)!;
        const assigneeId = ticket.assigneeEmail
          ? (userIdByEmail.get(ticket.assigneeEmail) ?? null)
          : null;
        const hasComments = (ticket.comments?.length ?? 0) > 0;
        const slaDueAt =
          ticket.minutesUntilSlaDue !== undefined
            ? new Date(Date.now() + ticket.minutesUntilSlaDue * 60_000)
            : null;
        const firstAgentResponseAt = hasComments ? new Date() : null;

        const ticketRes = await client.query<{ id: string }>(
          `INSERT INTO tickets (
             organization_id, title, description, status, priority,
             assignee_id, created_by, first_agent_response_at, sla_due_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           RETURNING id`,
          [
            organizationId,
            ticket.title,
            ticket.description,
            ticket.status,
            ticket.priority,
            assigneeId,
            createdBy,
            firstAgentResponseAt,
            slaDueAt,
          ],
        );
        const ticketId = ticketRes.rows[0]!.id;

        for (const comment of ticket.comments ?? []) {
          await client.query(
            `INSERT INTO comments (organization_id, ticket_id, author_id, body)
             VALUES ($1, $2, $3, $4)`,
            [
              organizationId,
              ticketId,
              userIdByEmail.get(comment.authorEmail)!,
              comment.body,
            ],
          );
        }
      }
    }
  });
}
