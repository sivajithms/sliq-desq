import { loadEnv } from '../config/env.js';
import { createDbPool } from '../db/pool.js';
import { PgSlaRepository } from '../repositories/slaRepository.js';
import { SlaService } from '../services/slaService.js';
import { SlaWorker } from './slaWorker.js';

async function main(): Promise<void> {
  const env = loadEnv();
  const pool = createDbPool(env.DATABASE_URL);
  const slaRepo = new PgSlaRepository(pool);
  const slaService = new SlaService(slaRepo);
  const worker = new SlaWorker(slaService, env.SLA_POLL_INTERVAL_SECONDS * 1000);

  worker.start();

  const shutdown = async (signal: string): Promise<void> => {
    console.log(`[sla-worker] Received ${signal}, shutting down...`);
    worker.stop();
    await pool.end();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((error) => {
  console.error('[sla-worker] Fatal startup error:', error);
  process.exit(1);
});
