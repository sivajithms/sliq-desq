import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SlaService } from '../services/slaService.js';
import { SlaWorker } from './slaWorker.js';

describe('worker/slaWorker', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('polls immediately, schedules next tick, and stops cleanly', async () => {
    vi.useFakeTimers();
    const processOverdueTickets = vi.fn().mockResolvedValue([]);
    const worker = new SlaWorker(
      { processOverdueTickets } as unknown as SlaService,
      10_000,
    );

    worker.start();
    // Calling start twice is a no-op
    worker.start();
    await Promise.resolve();
    expect(processOverdueTickets).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(10_000);
    expect(processOverdueTickets).toHaveBeenCalledTimes(2);

    worker.stop();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(processOverdueTickets).toHaveBeenCalledTimes(2);
  });

  it('logs errors and keeps polling on subsequent intervals', async () => {
    vi.useFakeTimers();
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const consoleLog = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    const processOverdueTickets = vi
      .fn()
      .mockRejectedValueOnce(new Error('db timeout'))
      .mockResolvedValueOnce([{ ticketId: 't-1' }]);

    const worker = new SlaWorker(
      { processOverdueTickets } as unknown as SlaService,
      5_000,
    );

    worker.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(consoleError).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(5_000);
    expect(processOverdueTickets).toHaveBeenCalledTimes(2);
    expect(consoleLog).toHaveBeenCalledWith(
      expect.stringContaining('Flagged 1 overdue ticket(s)'),
    );

    worker.stop();
  });
});
