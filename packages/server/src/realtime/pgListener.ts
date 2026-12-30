import pg from 'pg';
import type { SlaOverduePayload } from '@sliqdesk/shared';

export const SLA_OVERDUE_CHANNEL = 'sliqdesk_sla_overdue';

const RECONNECT_DELAY_MS = 3_000;

export class PgSlaNotificationListener {
  private client: pg.Client | null = null;
  private stopped = false;
  private reconnectTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly databaseUrl: string,
    private readonly onSlaOverdue: (payload: SlaOverduePayload) => void,
  ) {}

  async start(): Promise<void> {
    this.stopped = false;
    await this.connect();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.client) {
      const active = this.client;
      this.client = null;
      await active.end().catch(() => undefined);
    }
  }

  private async connect(): Promise<void> {
    if (this.stopped) {
      return;
    }

    const client = new pg.Client({ connectionString: this.databaseUrl });
    this.client = client;

    client.on('notification', (message) => {
      if (message.channel !== SLA_OVERDUE_CHANNEL || !message.payload) {
        return;
      }
      try {
        const parsed = JSON.parse(message.payload) as SlaOverduePayload;
        this.onSlaOverdue(parsed);
      } catch (error) {
        console.error('[pg-listener] Failed to parse SLA notification payload:', error);
      }
    });

    client.on('error', (error) => {
      console.error('[pg-listener] Connection error:', error.message);
      this.scheduleReconnect();
    });

    client.on('end', () => {
      if (!this.stopped) {
        this.scheduleReconnect();
      }
    });

    try {
      await client.connect();
      await client.query(`LISTEN ${SLA_OVERDUE_CHANNEL}`);
      console.log(`[pg-listener] Listening on channel "${SLA_OVERDUE_CHANNEL}"`);
    } catch (error) {
      console.error('[pg-listener] Failed to connect:', error);
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.reconnectTimer) {
      return;
    }
    if (this.client) {
      const old = this.client;
      this.client = null;
      old.removeAllListeners();
      old.end().catch(() => undefined);
    }
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect();
    }, RECONNECT_DELAY_MS);
  }
}
