import type pg from 'pg';
import type { SlaOverduePayload, TicketPriority, TicketStatus } from '@sliqdesk/shared';
import { withTransaction } from '../db/pool.js';
import { SLA_OVERDUE_CHANNEL } from '../realtime/pgListener.js';
import type { SlaRepository } from './types.js';

interface OverdueRow {
  id: string;
  organization_id: string;
  title: string;
  priority: TicketPriority;
  status: TicketStatus;
  sla_due_at: Date;
  sla_overdue_at: Date;
}

export class PgSlaRepository implements SlaRepository {
  constructor(private readonly pool: pg.Pool) {}

  async flagAndNotifyOverdueTickets(batchSize: number): Promise<SlaOverduePayload[]> {
    return withTransaction(this.pool, async (client) => {
      const result = await client.query<OverdueRow>(
        `WITH due AS (
           SELECT id
           FROM tickets
           WHERE priority IN ('high', 'urgent')
             AND status IN ('open', 'in_progress')
             AND first_agent_response_at IS NULL
             AND sla_overdue_at IS NULL
             AND sla_due_at IS NOT NULL
             AND sla_due_at <= NOW()
           ORDER BY sla_due_at ASC
           LIMIT $1
           FOR UPDATE SKIP LOCKED
         )
         UPDATE tickets t
         SET sla_overdue_at = NOW(), updated_at = NOW()
         FROM due
         WHERE t.id = due.id
         RETURNING
           t.id,
           t.organization_id,
           t.title,
           t.priority,
           t.status,
           t.sla_due_at,
           t.sla_overdue_at`,
        [batchSize],
      );

      const alerts: SlaOverduePayload[] = result.rows.map((row) => ({
        ticketId: row.id,
        organizationId: row.organization_id,
        title: row.title,
        priority: row.priority,
        status: row.status,
        slaDueAt: row.sla_due_at.toISOString(),
        slaOverdueAt: row.sla_overdue_at.toISOString(),
      }));

      // Emit Postgres NOTIFY inside the same transaction so rollbacks never leak alerts
      for (const alert of alerts) {
        await client.query('SELECT pg_notify($1, $2)', [
          SLA_OVERDUE_CHANNEL,
          JSON.stringify(alert),
        ]);
      }

      return alerts;
    });
  }
}
