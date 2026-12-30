import { Router } from 'express';
import { z } from 'zod';
import { createMemberSchema, updateMemberRoleSchema, uuidSchema } from '@sliqdesk/shared';
import type { MemberService } from '../../services/memberService.js';
import type { AuthService } from '../../services/authService.js';
import { createRequireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler, validate } from '../middleware/validate.js';

const memberIdParamsSchema = z.object({ id: uuidSchema });

export function createMemberRouter(
  memberService: MemberService,
  authService: AuthService,
  cookieName: string,
): Router {
  const router = Router();
  const requireAuth = createRequireAuth(authService, cookieName);

  router.use(requireAuth);

  // Readable by all org members so assignee pickers and filters work
  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const members = await memberService.listMembers(req.auth!);
      res.status(200).json({ items: members });
    }),
  );

  router.post(
    '/',
    requireRole('admin'),
    validate(createMemberSchema),
    asyncHandler(async (req, res) => {
      const member = await memberService.addMember(req.auth!, req.body);
      res.status(201).json(member);
    }),
  );

  router.patch(
    '/:id',
    requireRole('admin'),
    validate(memberIdParamsSchema, 'params'),
    validate(updateMemberRoleSchema),
    asyncHandler(async (req, res) => {
      const member = await memberService.updateMemberRole(
        req.auth!,
        req.params.id!,
        req.body,
      );
      res.status(200).json(member);
    }),
  );

  router.delete(
    '/:id',
    requireRole('admin'),
    validate(memberIdParamsSchema, 'params'),
    asyncHandler(async (req, res) => {
      await memberService.removeMember(req.auth!, req.params.id!);
      res.status(204).send();
    }),
  );

  return router;
}
