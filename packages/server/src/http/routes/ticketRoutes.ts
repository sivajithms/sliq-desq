import { Router } from 'express';
import { z } from 'zod';
import {
  createCommentSchema,
  createTicketSchema,
  ticketFilterQuerySchema,
  updateTicketSchema,
  uuidSchema,
} from '@sliqdesk/shared';
import type { AuthService } from '../../services/authService.js';
import type { TicketService } from '../../services/ticketService.js';
import { createRequireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler, validate } from '../middleware/validate.js';

const ticketIdParamsSchema = z.object({ id: uuidSchema });

export function createTicketRouter(
  ticketService: TicketService,
  authService: AuthService,
  cookieName: string,
): Router {
  const router = Router();
  const requireAuth = createRequireAuth(authService, cookieName);

  router.use(requireAuth);

  router.get(
    '/',
    validate(ticketFilterQuerySchema, 'query'),
    asyncHandler(async (req, res) => {
      const result = await ticketService.listTickets(req.auth!, req.query as never);
      res.status(200).json(result);
    }),
  );

  router.post(
    '/',
    requireRole('admin', 'agent'),
    validate(createTicketSchema),
    asyncHandler(async (req, res) => {
      const ticket = await ticketService.createTicket(req.auth!, req.body);
      res.status(201).json(ticket);
    }),
  );

  router.get(
    '/:id',
    validate(ticketIdParamsSchema, 'params'),
    asyncHandler(async (req, res) => {
      const detail = await ticketService.getTicketDetail(req.auth!, req.params.id!);
      res.status(200).json(detail);
    }),
  );

  router.patch(
    '/:id',
    requireRole('admin', 'agent'),
    validate(ticketIdParamsSchema, 'params'),
    validate(updateTicketSchema),
    asyncHandler(async (req, res) => {
      const ticket = await ticketService.updateTicket(
        req.auth!,
        req.params.id!,
        req.body,
      );
      res.status(200).json(ticket);
    }),
  );

  router.post(
    '/:id/comments',
    requireRole('admin', 'agent'),
    validate(ticketIdParamsSchema, 'params'),
    validate(createCommentSchema),
    asyncHandler(async (req, res) => {
      const comment = await ticketService.addComment(req.auth!, req.params.id!, req.body);
      res.status(201).json(comment);
    }),
  );

  return router;
}
