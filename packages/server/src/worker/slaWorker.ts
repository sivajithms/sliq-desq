import type { SlaService } from '../services/slaService.js';

export class SlaWorker {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private inFlight = false;

  constructor(
    private readonly slaService: SlaService,
    private readonly pollIntervalMs: number,
  ) {}

  start(): void {
    if (this.running) {
      return;
    }
    this.running = true;
    console.log(`[sla-worker] Started (polling every ${this.pollIntervalMs / 1000}s)`);
    void this.tick();
  }

  stop(): void {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private async tick(): Promise<void> {
    if (!this.running || this.inFlight) {
      return;
    }

    this.inFlight = true;
    try {
      const flagged = await this.slaService.processOverdueTickets();
      if (flagged.length > 0) {
        console.log(`[sla-worker] Flagged ${flagged.length} overdue ticket(s)`);
      }
    } catch (error) {
      console.error('[sla-worker] Error checking overdue tickets:', error);
    } finally {
      this.inFlight = false;
      if (this.running) {
        this.timer = setTimeout(() => {
          void this.tick();
        }, this.pollIntervalMs);
      }
    }
  }
}
