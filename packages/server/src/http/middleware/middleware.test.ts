import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../../domain/errors.js';
import type { AuthService } from '../../services/authService.js';
import {
  clearSessionCookie,
  createRequireAuth,
  requireRole,
  setSessionCookie,
} from './auth.js';
import { errorHandler, notFoundHandler } from './errorHandler.js';
import { asyncHandler, validate } from './validate.js';

function createMockRes() {
  const res = {
    statusCode: 200,
    jsonBody: undefined as unknown,
    status: vi.fn((code: number) => {
      res.statusCode = code;
      return res;
    }),
    json: vi.fn((body: unknown) => {
      res.jsonBody = body;
      return res;
    }),
    cookie: vi.fn(),
    clearCookie: vi.fn(),
  };
  return res;
}

describe('http/middleware/validate', () => {
  it('parses and replaces req.body, req.query, and req.params on success', () => {
    const req = {
      body: { name: '  Alice  ' },
      query: { page: '2' },
      params: { id: '42' },
    } as never;
    const next = vi.fn();

    validate(z.object({ name: z.string().trim() }), 'body')(req, {} as never, next);
    validate(z.object({ page: z.coerce.number() }), 'query')(req, {} as never, next);
    validate(z.object({ id: z.string() }), 'params')(req, {} as never, next);

    expect((req as { body: unknown }).body).toEqual({ name: 'Alice' });
    expect((req as { query: unknown }).query).toEqual({ page: 2 });
    expect((req as { params: unknown }).params).toEqual({ id: '42' });
    expect(next).toHaveBeenCalledTimes(3);
    expect(next).toHaveBeenLastCalledWith();
  });

  it('forwards BadRequestError with details on validation failure', () => {
    const req = { body: { name: 'A' } } as never;
    const next = vi.fn();

    validate(z.object({ name: z.string().min(3) }))(req, {} as never, next);

    const err = next.mock.calls[0]?.[0];
    expect(err).toBeInstanceOf(BadRequestError);
    expect(err.details).toHaveProperty('name');
  });

  it('asyncHandler catches rejected promises and forwards to next', async () => {
    const boom = new Error('async failure');
    const next = vi.fn();
    const wrapped = asyncHandler(async () => {
      throw boom;
    });

    wrapped({} as never, {} as never, next);
    await new Promise((resolve) => setImmediate(resolve));

    expect(next).toHaveBeenCalledWith(boom);
  });
});

describe('http/middleware/errorHandler', () => {
  it('notFoundHandler forwards NotFoundError', () => {
    const next = vi.fn();
    notFoundHandler({} as never, {} as never, next);
    expect(next.mock.calls[0]?.[0]).toBeInstanceOf(NotFoundError);
  });

  it('serializes AppError with optional details', () => {
    const res = createMockRes();
    const err = new BadRequestError('Invalid input', { field: ['bad'] });

    errorHandler(err, {} as never, res as never, vi.fn());

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: {
        code: 'BAD_REQUEST',
        message: 'Invalid input',
        details: { field: ['bad'] },
      },
    });
  });

  it('handles malformed JSON SyntaxError as 400 INVALID_JSON', () => {
    const res = createMockRes();
    const err = Object.assign(new SyntaxError('Unexpected token'), { status: 400 });

    errorHandler(err, {} as never, res as never, vi.fn());

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: {
        code: 'INVALID_JSON',
        message: 'Request body must be valid JSON',
      },
    });
  });

  it('hides internal error details behind 500 INTERNAL_ERROR', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = createMockRes();

    errorHandler(new Error('secret db crash'), {} as never, res as never, vi.fn());

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred',
      },
    });
    consoleSpy.mockRestore();
  });
});

describe('http/middleware/auth', () => {
  it('sets and clears session cookie with safe flags', () => {
    const res = createMockRes();
    const expires = new Date('2026-01-01T00:00:00.000Z');
    const cfg = { cookieName: 'sliqdesk_session', secure: true };

    setSessionCookie(res as never, cfg, 'raw-tok', expires);
    expect(res.cookie).toHaveBeenCalledWith('sliqdesk_session', 'raw-tok', {
      httpOnly: true,
      sameSite: 'lax',
      secure: true,
      path: '/',
      expires,
    });

    clearSessionCookie(res as never, cfg);
    expect(res.clearCookie).toHaveBeenCalledWith('sliqdesk_session', {
      httpOnly: true,
      sameSite: 'lax',
      secure: true,
      path: '/',
    });
  });

  it('requireAuth rejects missing, empty, or invalid session cookies', async () => {
    const authService = {
      authenticateToken: vi.fn().mockResolvedValue(null),
    } as unknown as AuthService;
    const middleware = createRequireAuth(authService, 'sliqdesk_session');

    const nextMissing = vi.fn();
    await middleware({ cookies: {} } as never, {} as never, nextMissing);
    expect(nextMissing.mock.calls[0]?.[0]).toBeInstanceOf(UnauthorizedError);

    const nextInvalid = vi.fn();
    await middleware(
      { cookies: { sliqdesk_session: 'bad' } } as never,
      {} as never,
      nextInvalid,
    );
    expect(nextInvalid.mock.calls[0]?.[0]).toBeInstanceOf(UnauthorizedError);
  });

  it('requireAuth attaches req.auth when session is valid', async () => {
    const context = {
      sessionId: 's-1',
      userId: 'u-1',
      organizationId: 'org-1',
      role: 'admin' as const,
      name: 'Alice',
      email: 'alice@acme.test',
    };
    const authService = {
      authenticateToken: vi.fn().mockResolvedValue({ context, session: {} }),
    } as unknown as AuthService;
    const middleware = createRequireAuth(authService, 'sliqdesk_session');

    const req = { cookies: { sliqdesk_session: 'valid-token' } } as {
      cookies: Record<string, string>;
      auth?: unknown;
    };
    const next = vi.fn();
    await middleware(req as never, {} as never, next);

    expect(req.auth).toEqual(context);
    expect(next).toHaveBeenCalledWith();
  });

  it('requireRole enforces allowed roles', () => {
    const adminOnly = requireRole('admin');

    const nextUnauth = vi.fn();
    adminOnly({} as never, {} as never, nextUnauth);
    expect(nextUnauth.mock.calls[0]?.[0]).toBeInstanceOf(UnauthorizedError);

    const nextForbidden = vi.fn();
    adminOnly({ auth: { role: 'agent' } } as never, {} as never, nextForbidden);
    expect(nextForbidden.mock.calls[0]?.[0]).toBeInstanceOf(ForbiddenError);

    const nextOk = vi.fn();
    adminOnly({ auth: { role: 'admin' } } as never, {} as never, nextOk);
    expect(nextOk).toHaveBeenCalledWith();
  });
});
