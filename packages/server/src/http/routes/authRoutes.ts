import { Router } from 'express';
import { loginSchema, signupSchema } from '@sliqdesk/shared';
import type { AuthService } from '../../services/authService.js';
import {
  clearSessionCookie,
  createRequireAuth,
  setSessionCookie,
  type CookieConfig,
} from '../middleware/auth.js';
import { asyncHandler, validate } from '../middleware/validate.js';
import { UnauthorizedError } from '../../domain/errors.js';

export function createAuthRouter(
  authService: AuthService,
  cookieConfig: CookieConfig,
): Router {
  const router = Router();
  const requireAuth = createRequireAuth(authService, cookieConfig.cookieName);

  router.post(
    '/signup',
    validate(signupSchema),
    asyncHandler(async (req, res) => {
      const result = await authService.signup(req.body);
      setSessionCookie(res, cookieConfig, result.sessionToken, result.expiresAt);
      res.status(201).json(result.session);
    }),
  );

  router.post(
    '/login',
    validate(loginSchema),
    asyncHandler(async (req, res) => {
      const result = await authService.login(req.body);
      setSessionCookie(res, cookieConfig, result.sessionToken, result.expiresAt);
      res.status(200).json(result.session);
    }),
  );

  router.post(
    '/logout',
    requireAuth,
    asyncHandler(async (req, res) => {
      await authService.logout(req.auth!.sessionId);
      clearSessionCookie(res, cookieConfig);
      res.status(204).send();
    }),
  );

  router.get(
    '/me',
    requireAuth,
    asyncHandler(async (req, res) => {
      const token = req.cookies?.[cookieConfig.cookieName];
      const resolved =
        typeof token === 'string' ? await authService.authenticateToken(token) : null;
      if (!resolved) {
        throw new UnauthorizedError();
      }
      res.status(200).json(resolved.session);
    }),
  );

  return router;
}
