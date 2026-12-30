import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import type pg from 'pg';
import { API_ROUTES } from '@sliqdesk/shared';
import type { CookieConfig } from './http/middleware/auth.js';
import { errorHandler, notFoundHandler } from './http/middleware/errorHandler.js';
import { createAuthRouter } from './http/routes/authRoutes.js';
import { createHealthRouter } from './http/routes/healthRoutes.js';
import { createMemberRouter } from './http/routes/memberRoutes.js';
import { createTicketRouter } from './http/routes/ticketRoutes.js';
import type { AuthService } from './services/authService.js';
import type { MemberService } from './services/memberService.js';
import type { TicketService } from './services/ticketService.js';

export interface AppDependencies {
  pool: pg.Pool;
  authService: AuthService;
  memberService: MemberService;
  ticketService: TicketService;
  cookieConfig: CookieConfig;
}

export function createApp(deps: AppDependencies): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.use(API_ROUTES.HEALTH, createHealthRouter(deps.pool));
  app.use('/api/auth', createAuthRouter(deps.authService, deps.cookieConfig));
  app.use(
    API_ROUTES.MEMBERS.BASE,
    createMemberRouter(
      deps.memberService,
      deps.authService,
      deps.cookieConfig.cookieName,
    ),
  );
  app.use(
    API_ROUTES.TICKETS.BASE,
    createTicketRouter(
      deps.ticketService,
      deps.authService,
      deps.cookieConfig.cookieName,
    ),
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
