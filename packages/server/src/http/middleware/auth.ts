import type { RequestHandler, Response } from 'express';
import type { Role } from '@sliqdesk/shared';
import { ForbiddenError, UnauthorizedError } from '../../domain/errors.js';
import type { AuthContext } from '../../repositories/types.js';
import type { AuthService } from '../../services/authService.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export interface CookieConfig {
  cookieName: string;
  secure: boolean;
}

export function setSessionCookie(
  res: Response,
  config: CookieConfig,
  token: string,
  expiresAt: Date,
): void {
  res.cookie(config.cookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.secure,
    path: '/',
    expires: expiresAt,
  });
}

export function clearSessionCookie(res: Response, config: CookieConfig): void {
  res.clearCookie(config.cookieName, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.secure,
    path: '/',
  });
}

export function createRequireAuth(
  authService: AuthService,
  cookieName: string,
): RequestHandler {
  return async (req, _res, next) => {
    try {
      const token = req.cookies?.[cookieName];
      if (typeof token !== 'string' || token.length === 0) {
        return next(new UnauthorizedError());
      }

      const resolved = await authService.authenticateToken(token);
      if (!resolved) {
        return next(new UnauthorizedError('Session expired or invalid'));
      }

      req.auth = resolved.context;
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

export function requireRole(...allowedRoles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) {
      return next(new UnauthorizedError());
    }
    if (!allowedRoles.includes(req.auth.role)) {
      return next(new ForbiddenError());
    }
    return next();
  };
}
