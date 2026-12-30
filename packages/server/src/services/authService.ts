import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { AuthSessionDto, LoginInput, SignupInput } from '@sliqdesk/shared';
import { ConflictError, UnauthorizedError } from '../domain/errors.js';
import type { AuthContext, AuthRepository } from '../repositories/types.js';

export interface AuthResult {
  sessionToken: string;
  expiresAt: Date;
  session: AuthSessionDto;
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function buildOrgSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'org'}-${suffix}`;
}

function isPgUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '23505'
  );
}

export class AuthService {
  constructor(
    private readonly authRepo: AuthRepository,
    private readonly sessionTtlHours: number,
  ) {}

  async signup(input: SignupInput): Promise<AuthResult> {
    const email = input.email.toLowerCase();
    const existing = await this.authRepo.findActiveUserByEmail(email);
    if (existing) {
      throw new ConflictError('An account with this email already exists', 'EMAIL_TAKEN');
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    const slug = buildOrgSlug(input.organizationName);

    let created;
    try {
      created = await this.authRepo.createOrganizationWithAdmin({
        organizationName: input.organizationName,
        organizationSlug: slug,
        name: input.name,
        email,
        passwordHash,
      });
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new ConflictError(
          'An account with this email already exists',
          'EMAIL_TAKEN',
        );
      }
      throw error;
    }

    return this.issueSession(created.user.organizationId, created.user.id, created);
  }

  async login(input: LoginInput): Promise<AuthResult> {
    const found = await this.authRepo.findActiveUserByEmail(input.email.toLowerCase());
    if (!found) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const matches = await bcrypt.compare(input.password, found.passwordHash);
    if (!matches) {
      throw new UnauthorizedError('Invalid email or password');
    }

    return this.issueSession(found.user.organizationId, found.user.id, {
      user: found.user,
      organization: found.organization,
    });
  }

  async logout(sessionId: string): Promise<void> {
    await this.authRepo.deleteSessionById(sessionId);
  }

  async authenticateToken(rawToken: string): Promise<{
    context: AuthContext;
    session: AuthSessionDto;
  } | null> {
    if (!rawToken) {
      return null;
    }
    const resolved = await this.authRepo.findActiveSessionByTokenHash(
      hashToken(rawToken),
    );
    if (!resolved) {
      return null;
    }

    return {
      context: {
        sessionId: resolved.sessionId,
        userId: resolved.user.id,
        organizationId: resolved.user.organizationId,
        role: resolved.user.role,
        name: resolved.user.name,
        email: resolved.user.email,
      },
      session: {
        user: resolved.user,
        organization: resolved.organization,
      },
    };
  }

  private async issueSession(
    organizationId: string,
    userId: string,
    session: AuthSessionDto,
  ): Promise<AuthResult> {
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + this.sessionTtlHours * 3_600_000);
    await this.authRepo.createSession({
      organizationId,
      userId,
      tokenHash: hashToken(rawToken),
      expiresAt,
    });

    return {
      sessionToken: rawToken,
      expiresAt,
      session,
    };
  }
}
