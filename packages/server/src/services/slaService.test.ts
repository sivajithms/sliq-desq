import { describe, expect, it, vi } from 'vitest';
import type { SlaOverduePayload } from '@sliqdesk/shared';
import type { SlaRepository } from '../repositories/types.js';
import { SlaService } from './slaService.js';

describe('services/slaService', () => {
  it('delegates atomic flagging and notification to repository with configured batch size', async () => {
    const sample: SlaOverduePayload[] = [
      {
        ticketId: 't-1',
        organizationId: 'org-1',
        title: 'Urgent outage',
        priority: 'urgent',
        status: 'open',
        slaDueAt: '2026-01-01T10:01:00.000Z',
        slaOverdueAt: '2026-01-01T10:01:10.000Z',
      },
    ];
    const repo: SlaRepository = {
      flagAndNotifyOverdueTickets: vi.fn().mockResolvedValue(sample),
    };

    const service = new SlaService(repo, 25);
    const result = await service.processOverdueTickets();

    expect(repo.flagAndNotifyOverdueTickets).toHaveBeenCalledWith(25);
    expect(result).toEqual(sample);
  });

  it('uses default batch size 50 and handles empty batches', async () => {
    const repo: SlaRepository = {
      flagAndNotifyOverdueTickets: vi.fn().mockResolvedValue([]),
    };
    const service = new SlaService(repo);
    const result = await service.processOverdueTickets();

    expect(repo.flagAndNotifyOverdueTickets).toHaveBeenCalledWith(50);
    expect(result).toEqual([]);
  });

  it('propagates repository errors cleanly', async () => {
    const repo: SlaRepository = {
      flagAndNotifyOverdueTickets: vi.fn().mockRejectedValue(new Error('pg error')),
    };
    const service = new SlaService(repo);

    await expect(service.processOverdueTickets()).rejects.toThrow('pg error');
  });
});
