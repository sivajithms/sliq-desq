import { describe, expect, it, vi } from 'vitest';
import { ConflictError, ForbiddenError, NotFoundError } from '../domain/errors.js';
import type { RealtimePublisher } from '../realtime/types.js';
import type { AuthContext, MemberRepository } from '../repositories/types.js';
import { MemberService } from './memberService.js';

function createPublisher(): RealtimePublisher {
  return {
    ticketCreated: vi.fn(),
    ticketUpdated: vi.fn(),
    commentCreated: vi.fn(),
    slaOverdue: vi.fn(),
    memberChanged: vi.fn(),
    revokeUserSessions: vi.fn(),
  };
}

function createMemberRepo(overrides: Partial<MemberRepository> = {}): MemberRepository {
  return {
    listByOrg: vi.fn().mockResolvedValue([]),
    findActiveById: vi.fn().mockResolvedValue(null),
    createMember: vi.fn(),
    updateRole: vi.fn(),
    removeMember: vi.fn(),
    ...overrides,
  };
}

const adminActor: AuthContext = {
  sessionId: 's-1',
  userId: 'u-admin',
  organizationId: 'org-1',
  role: 'admin',
  name: 'Alice',
  email: 'admin@acme.test',
};

const agentActor: AuthContext = { ...adminActor, userId: 'u-agent', role: 'agent' };

describe('services/memberService', () => {
  it('blocks non-admins from adding, updating, or removing members', async () => {
    const service = new MemberService(createMemberRepo(), createPublisher());

    await expect(
      service.addMember(agentActor, {
        name: 'Bob',
        email: 'bob@acme.test',
        role: 'viewer',
        password: 'Password123!',
      }),
    ).rejects.toThrow(ForbiddenError);
    await expect(
      service.updateMemberRole(agentActor, 'u-2', { role: 'admin' }),
    ).rejects.toThrow(ForbiddenError);
    await expect(service.removeMember(agentActor, 'u-2')).rejects.toThrow(ForbiddenError);
  });

  it('prevents demoting or removing the last admin', async () => {
    const repo = createMemberRepo({
      updateRole: vi.fn().mockResolvedValue({ status: 'last_admin' }),
      removeMember: vi.fn().mockResolvedValue({ status: 'last_admin' }),
    });
    const service = new MemberService(repo, createPublisher());

    await expect(
      service.updateMemberRole(adminActor, 'u-admin', { role: 'agent' }),
    ).rejects.toThrow(ConflictError);
    await expect(service.removeMember(adminActor, 'u-admin')).rejects.toThrow(
      ConflictError,
    );
  });

  it('returns 404 when targeting a member outside the org', async () => {
    const repo = createMemberRepo({
      removeMember: vi.fn().mockResolvedValue({ status: 'not_found' }),
    });
    const service = new MemberService(repo, createPublisher());

    await expect(service.removeMember(adminActor, 'other-org-user')).rejects.toThrow(
      NotFoundError,
    );
  });

  it('revokes live sessions and notifies org when removing a member', async () => {
    const publisher = createPublisher();
    const repo = createMemberRepo({
      removeMember: vi.fn().mockResolvedValue({ status: 'removed', memberId: 'u-agent' }),
    });
    const service = new MemberService(repo, publisher);

    await service.removeMember(adminActor, 'u-agent');

    expect(repo.removeMember).toHaveBeenCalledWith({
      organizationId: 'org-1',
      memberId: 'u-agent',
    });
    expect(publisher.revokeUserSessions).toHaveBeenCalledWith(
      'u-agent',
      expect.any(String),
    );
    expect(publisher.memberChanged).toHaveBeenCalledWith('org-1', {
      action: 'removed',
      memberId: 'u-agent',
    });
  });
});
