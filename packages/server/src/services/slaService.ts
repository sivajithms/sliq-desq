import type { SlaOverduePayload } from '@sliqdesk/shared';
import type { SlaRepository } from '../repositories/types.js';

export class SlaService {
  constructor(
    private readonly slaRepo: SlaRepository,
    private readonly batchSize = 50,
  ) {}

  async processOverdueTickets(): Promise<SlaOverduePayload[]> {
    return this.slaRepo.flagAndNotifyOverdueTickets(this.batchSize);
  }
}
