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
const viewerActor: AuthContext = { ...adminActor, userId: 'u-viewer', role: 'viewer' };

describe('services/memberService', () => {
  it('lists members scoped to actor organization', async () => {
    const repo = createMemberRepo();
    const service = new MemberService(repo, createPublisher());

    await service.listMembers(viewerActor);
    expect(repo.listByOrg).toHaveBeenCalledWith('org-1');
  });

  it('hashes password, lowercases email, and emits memberChanged when adding a member', async () => {
    const created = {
      id: 'u-new',
      organizationId: 'org-1',
      name: 'Bob',
      email: 'bob@acme.test',
      role: 'agent' as const,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    const repo = createMemberRepo({ createMember: vi.fn().mockResolvedValue(created) });
    const publisher = createPublisher();
    const service = new MemberService(repo, publisher);

    const result = await service.addMember(adminActor, {
      name: 'Bob',
      email: 'BOB@acme.test',
      role: 'agent',
      password: 'Password123!',
    });

    expect(result).toEqual(created);
    const saved = vi.mocked(repo.createMember).mock.calls[0]![0];
    expect(saved.email).toBe('bob@acme.test');
    expect(saved.passwordHash).not.toBe('Password123!');
    expect(publisher.memberChanged).toHaveBeenCalledWith('org-1', {
      action: 'added',
      memberId: 'u-new',
    });
  });

  it('maps duplicate email on addMember to 409 and rethrows unexpected errors', async () => {
    const repo = createMemberRepo({
      createMember: vi
        .fn()
        .mockRejectedValueOnce(Object.assign(new Error('dup'), { code: '23505' }))
        .mockRejectedValueOnce(new Error('connection lost')),
    });
    const service = new MemberService(repo, createPublisher());

    await expect(
      service.addMember(adminActor, {
        name: 'Bob',
        email: 'bob@acme.test',
        role: 'viewer',
        password: 'Password123!',
      }),
    ).rejects.toThrow(ConflictError);

    await expect(
      service.addMember(adminActor, {
        name: 'Bob',
        email: 'bob@acme.test',
        role: 'viewer',
        password: 'Password123!',
      }),
    ).rejects.toThrow('connection lost');
  });

  it('updates role and emits memberChanged on success', async () => {
    const updated = {
      id: 'u-agent',
      organizationId: 'org-1',
      name: 'Adam',
      email: 'agent@acme.test',
      role: 'admin' as const,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    const repo = createMemberRepo({
      updateRole: vi.fn().mockResolvedValue({ status: 'updated', member: updated }),
    });
    const publisher = createPublisher();
    const service = new MemberService(repo, publisher);

    const result = await service.updateMemberRole(adminActor, 'u-agent', {
      role: 'admin',
    });

    expect(result).toEqual(updated);
    expect(publisher.memberChanged).toHaveBeenCalledWith('org-1', {
      action: 'updated',
      memberId: 'u-agent',
    });
  });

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
      service.updateMemberRole(viewerActor, 'u-2', { role: 'admin' }),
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

  it('returns 404 when updating or removing a member outside the org', async () => {
    const repo = createMemberRepo({
      updateRole: vi.fn().mockResolvedValue({ status: 'not_found' }),
      removeMember: vi.fn().mockResolvedValue({ status: 'not_found' }),
    });
    const service = new MemberService(repo, createPublisher());

    await expect(
      service.updateMemberRole(adminActor, 'other-org-user', { role: 'viewer' }),
    ).rejects.toThrow(NotFoundError);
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
