import bcrypt from 'bcryptjs';
import type {
  CreateMemberInput,
  MemberDto,
  UpdateMemberRoleInput,
} from '@sliqdesk/shared';
import { ConflictError, NotFoundError } from '../domain/errors.js';
import { assertCanManageMembers } from '../domain/policies.js';
import type { RealtimePublisher } from '../realtime/types.js';
import type { AuthContext, MemberRepository } from '../repositories/types.js';

function isPgUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '23505'
  );
}

export class MemberService {
  constructor(
    private readonly memberRepo: MemberRepository,
    private readonly publisher: RealtimePublisher,
  ) {}

  async listMembers(actor: AuthContext): Promise<MemberDto[]> {
    return this.memberRepo.listByOrg(actor.organizationId);
  }

  async addMember(actor: AuthContext, input: CreateMemberInput): Promise<MemberDto> {
    assertCanManageMembers(actor.role);
    const passwordHash = await bcrypt.hash(input.password, 10);

    try {
      const member = await this.memberRepo.createMember({
        organizationId: actor.organizationId,
        name: input.name,
        email: input.email.toLowerCase(),
        role: input.role,
        passwordHash,
      });

      this.publisher.memberChanged(actor.organizationId, {
        action: 'added',
        memberId: member.id,
      });

      return member;
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new ConflictError(
          'An active user with this email already exists',
          'EMAIL_TAKEN',
        );
      }
      throw error;
    }
  }

  async updateMemberRole(
    actor: AuthContext,
    memberId: string,
    input: UpdateMemberRoleInput,
  ): Promise<MemberDto> {
    assertCanManageMembers(actor.role);

    const result = await this.memberRepo.updateRole({
      organizationId: actor.organizationId,
      memberId,
      role: input.role,
    });

    if (result.status === 'not_found') {
      throw new NotFoundError('Member not found');
    }
    if (result.status === 'last_admin') {
      throw new ConflictError(
        'Cannot demote the last remaining admin in the organization',
        'LAST_ADMIN',
      );
    }

    this.publisher.memberChanged(actor.organizationId, {
      action: 'updated',
      memberId: result.member.id,
    });

    return result.member;
  }

  async removeMember(actor: AuthContext, memberId: string): Promise<void> {
    assertCanManageMembers(actor.role);

    const result = await this.memberRepo.removeMember({
      organizationId: actor.organizationId,
      memberId,
    });

    if (result.status === 'not_found') {
      throw new NotFoundError('Member not found');
    }
    if (result.status === 'last_admin') {
      throw new ConflictError(
        'Cannot remove the last remaining admin in the organization',
        'LAST_ADMIN',
      );
    }

    this.publisher.revokeUserSessions(
      memberId,
      'Your account was removed from the organization',
    );
    this.publisher.memberChanged(actor.organizationId, {
      action: 'removed',
      memberId,
    });
  }
}
