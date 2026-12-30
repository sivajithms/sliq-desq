import bcrypt from 'bcryptjs';
import { describe, expect, it, vi } from 'vitest';
import { ConflictError, UnauthorizedError } from '../domain/errors.js';
import { parseCookieHeader } from '../realtime/socketServer.js';
import type { AuthRepository } from '../repositories/types.js';
import { AuthService } from './authService.js';

function createMockAuthRepo(overrides: Partial<AuthRepository> = {}): AuthRepository {
  return {
    createOrganizationWithAdmin: vi.fn(),
    findActiveUserByEmail: vi.fn().mockResolvedValue(null),
    createSession: vi.fn().mockResolvedValue({ id: 'sess-1' }),
    findActiveSessionByTokenHash: vi.fn().mockResolvedValue(null),
    deleteSessionById: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe('services/authService', () => {
  it('signs up a new organization with admin role and stores hashed session token', async () => {
    const createdUser = {
      id: 'u-1',
      organizationId: 'org-1',
      name: 'Alice',
      email: 'alice@example.com',
      role: 'admin' as const,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    const createdOrg = { id: 'org-1', name: 'Acme', slug: 'acme-123' };

    const repo = createMockAuthRepo({
      createOrganizationWithAdmin: vi
        .fn()
        .mockResolvedValue({ user: createdUser, organization: createdOrg }),
    });

    const service = new AuthService(repo, 24);
    const result = await service.signup({
      organizationName: 'Acme',
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Password123!',
    });

    expect(result.session.user.role).toBe('admin');
    expect(result.session.organization.id).toBe('org-1');
    expect(repo.createSession).toHaveBeenCalledTimes(1);

    const savedSession = vi.mocked(repo.createSession).mock.calls[0]![0];
    expect(savedSession.tokenHash).not.toBe(result.sessionToken);
    expect(savedSession.tokenHash).toHaveLength(64); // SHA-256 hex
  });

  it('rejects duplicate signup email with 409', async () => {
    const repo = createMockAuthRepo({
      findActiveUserByEmail: vi.fn().mockResolvedValue({
        user: { id: 'u-1' },
        organization: { id: 'org-1' },
        passwordHash: 'hash',
      }),
    });

    const service = new AuthService(repo, 24);
    await expect(
      service.signup({
        organizationName: 'Acme',
        name: 'Alice',
        email: 'alice@example.com',
        password: 'Password123!',
      }),
    ).rejects.toThrow(ConflictError);
  });

  it('rejects invalid login credentials with 401', async () => {
    const passwordHash = await bcrypt.hash('CorrectPassword!', 4);
    const repo = createMockAuthRepo({
      findActiveUserByEmail: vi.fn().mockResolvedValue({
        user: {
          id: 'u-1',
          organizationId: 'org-1',
          name: 'Alice',
          email: 'alice@example.com',
          role: 'admin',
          isActive: true,
          createdAt: new Date().toISOString(),
        },
        organization: { id: 'org-1', name: 'Acme', slug: 'acme' },
        passwordHash,
      }),
    });

    const service = new AuthService(repo, 24);
    await expect(
      service.login({ email: 'alice@example.com', password: 'WrongPassword!' }),
    ).rejects.toThrow(UnauthorizedError);
  });

  it('parses cookie headers safely for Socket.IO handshake', () => {
    expect(parseCookieHeader('a=1; sliqdesk_session=tok%3D123; b=2')).toEqual({
      a: '1',
      sliqdesk_session: 'tok=123',
      b: '2',
    });
    expect(parseCookieHeader(undefined)).toEqual({});
  });
});
