import http from 'node:http';
import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { runMigrations } from './db/migrate.js';
import { createDbPool } from './db/pool.js';
import { runSeed } from './db/seed.js';
import { PgSlaNotificationListener } from './realtime/pgListener.js';
import { createSocketServer } from './realtime/socketServer.js';
import { PgAuthRepository } from './repositories/authRepository.js';
import { PgMemberRepository } from './repositories/memberRepository.js';
import { PgTicketRepository } from './repositories/ticketRepository.js';
import { AuthService } from './services/authService.js';
import { MemberService } from './services/memberService.js';
import { TicketService } from './services/ticketService.js';

async function main(): Promise<void> {
  const env = loadEnv();
  const pool = createDbPool(env.DATABASE_URL);

  const applied = await runMigrations(pool);
  if (applied.length > 0) {
    console.log(`[db] Applied migrations: ${applied.join(', ')}`);
  }

  if (env.SEED_ON_STARTUP) {
    await runSeed(pool, env.SEED_DEFAULT_PASSWORD);
    console.log('[db] Seed check complete');
  }

  const authRepo = new PgAuthRepository(pool);
  const memberRepo = new PgMemberRepository(pool);
  const ticketRepo = new PgTicketRepository(pool);
  const authService = new AuthService(authRepo, env.SESSION_TTL_HOURS);

  // Register the delegating handler BEFORE attaching Socket.IO so Socket.IO
  // wraps it and exclusively handles /socket.io/* without Express returning 404.
  let appHandler: http.RequestListener | null = null;
  const server = http.createServer((req, res) => {
    if (appHandler) {
      appHandler(req, res);
    }
  });
  const { io, publisher } = createSocketServer(
    server,
    authService,
    env.SESSION_COOKIE_NAME,
  );

  const memberService = new MemberService(memberRepo, publisher);
  const ticketService = new TicketService(ticketRepo, memberRepo, publisher, {
    highMinutes: env.SLA_HIGH_MINUTES,
    urgentMinutes: env.SLA_URGENT_MINUTES,
  });

  appHandler = createApp({
    pool,
    authService,
    memberService,
    ticketService,
    cookieConfig: {
      cookieName: env.SESSION_COOKIE_NAME,
      secure: env.COOKIE_SECURE,
    },
  });

  const pgListener = new PgSlaNotificationListener(env.DATABASE_URL, (payload) => {
    publisher.slaOverdue(payload);
  });
  await pgListener.start();

  server.listen(env.PORT, '0.0.0.0', () => {
    console.log(`[api] SliqDesk server listening on http://0.0.0.0:${env.PORT}`);
  });

  const shutdown = async (signal: string): Promise<void> => {
    console.log(`[api] Received ${signal}, shutting down...`);
    await pgListener.stop();
    await new Promise<void>((resolve) => io.close(() => resolve()));
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((error) => {
  console.error('[api] Fatal startup error:', error);
  process.exit(1);
});
