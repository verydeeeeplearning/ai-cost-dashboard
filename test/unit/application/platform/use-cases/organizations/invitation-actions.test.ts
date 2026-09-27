import { describe, expect, it } from 'vitest'
import { ListOrganizationInvitations } from '@/application/platform/use-cases/organizations/list-organization-invitations'
import { CreateInvitation } from '@/application/platform/use-cases/organizations/create-invitation'
import { RevokeInvitation } from '@/application/platform/use-cases/organizations/revoke-invitation'
import { ListMyInvitations } from '@/application/platform/use-cases/organizations/list-my-invitations'
import { AcceptInvitation } from '@/application/platform/use-cases/organizations/accept-invitation'
import { DeclineInvitation } from '@/application/platform/use-cases/organizations/decline-invitation'
import { ListAuditEvents } from '@/application/platform/use-cases/organizations/list-audit-events'
import type { RequestContext } from '@/application/platform/request-context'
import { createIdentityFakes } from '../../../../../support/platform-identity-fakes'

const ORG_ID = '00000000-0000-4000-8000-000000000201'
const ADMIN_ID = '00000000-0000-4000-8000-000000000101'
const GUEST_ID = '00000000-0000-4000-8000-000000000102'
const INVITE_ID = '00000000-0000-4000-8000-000000000301'
const now = new Date('2026-09-01T00:00:00.000Z')

function setup() {
  const fakes = createIdentityFakes()
  fakes.state.users.push(
    {
      id: ADMIN_ID,
      clerkUserId: 'clerk-admin',
      email: 'admin@example.com',
      displayName: '관리자',
      profileSyncedAt: now,
      deletedAt: null,
    },
    {
      id: GUEST_ID,
      clerkUserId: 'clerk-guest',
      email: 'guest@example.com',
      displayName: '초대 사용자',
      profileSyncedAt: now,
      deletedAt: null,
    },
  )
  fakes.state.organizations.push({
    id: ORG_ID,
    name: '내 조직',
    kind: 'personal',
    createdBy: ADMIN_ID,
    createdAt: now,
  })
  fakes.state.memberships.push({
    organizationId: ORG_ID,
    userId: ADMIN_ID,
    roles: ['admin'],
    status: 'active',
    joinedAt: now,
  })
  return fakes
}

function adminContext(at = now): RequestContext {
  return {
    actor: {
      kind: 'user',
      userId: ADMIN_ID,
      verifiedEmail: 'admin@example.com',
      memberships: [{ organizationId: ORG_ID, roles: ['admin'] }],
      platformRoles: [],
    },
    requestId: 'request-1',
    now: at,
  }
}

function guestContext(at = now): RequestContext {
  return {
    actor: {
      kind: 'user',
      userId: GUEST_ID,
      verifiedEmail: 'guest@example.com',
      memberships: [],
      platformRoles: [],
    },
    requestId: 'request-2',
    now: at,
  }
}

function viewerContext(): RequestContext {
  return {
    ...guestContext(),
    actor: {
      kind: 'user',
      userId: GUEST_ID,
      verifiedEmail: 'guest@example.com',
      memberships: [{ organizationId: ORG_ID, roles: ['viewer'] }],
      platformRoles: [],
    },
  }
}

function addInvitation(
  fakes: ReturnType<typeof setup>,
  overrides: Partial<(typeof fakes.state.invitations)[number]> = {},
) {
  fakes.state.invitations.push({
    id: INVITE_ID,
    organizationId: ORG_ID,
    email: 'guest@example.com',
    roles: ['viewer'],
    status: 'pending',
    invitedBy: ADMIN_ID,
    createdAt: now,
    expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
    ...overrides,
  })
}

describe('초대와 감사 유스케이스', () => {
  it('U15~U17과 U21은 다른 조직 404, 같은 조직의 권한 부족 403, 익명 401로 구분한다', async () => {
    const fakes = setup()
    addInvitation(fakes)
    fakes.state.memberships.push({
      organizationId: ORG_ID,
      userId: GUEST_ID,
      roles: ['viewer'],
      status: 'active',
      joinedAt: now,
    })
    const otherOrganization = '00000000-0000-4000-8000-000000000299'
    const actions = [
      (ctx: RequestContext, orgId: string) =>
        new ListOrganizationInvitations(fakes.unitOfWork).execute(ctx, orgId),
      (ctx: RequestContext, orgId: string) =>
        new CreateInvitation({ unitOfWork: fakes.unitOfWork, ids: fakes.ids }).execute(
          ctx,
          orgId,
          'new@example.com',
          ['viewer'],
        ),
      (ctx: RequestContext, orgId: string) =>
        new RevokeInvitation(fakes.unitOfWork).execute(ctx, orgId, INVITE_ID),
      (ctx: RequestContext, orgId: string) =>
        new ListAuditEvents(fakes.unitOfWork).execute(ctx, orgId, { limit: 10 }),
    ]
    for (const action of actions) {
      await expect(action(adminContext(), otherOrganization)).rejects.toMatchObject({
        code: 'NOT_FOUND',
      })
      await expect(action(viewerContext(), ORG_ID)).rejects.toMatchObject({ code: 'FORBIDDEN' })
      await expect(
        action({ actor: { kind: 'anonymous' }, requestId: 'request-3', now }, ORG_ID),
      ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
    }
  })

  it('U15는 만료한 대기 초대를 저장 상태 변경 없이 expired로 표시한다', async () => {
    const fakes = setup()
    addInvitation(fakes)
    const at = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)
    const items = await new ListOrganizationInvitations(fakes.unitOfWork).execute(
      adminContext(at),
      ORG_ID,
      'expired',
    )
    expect(items).toMatchObject([
      { id: INVITE_ID, status: 'expired', organization: { id: ORG_ID } },
    ])
    expect(fakes.state.invitations[0]?.status).toBe('pending')
  })

  it('U15는 기본 목록에서 만료 전 대기 초대만 반환하고, 전체 목록에는 처리한 초대도 포함한다', async () => {
    const fakes = setup()
    addInvitation(fakes)
    addInvitation(fakes, { id: 'invite-revoked', email: 'other@example.com', status: 'revoked' })
    const useCase = new ListOrganizationInvitations(fakes.unitOfWork)
    expect((await useCase.execute(adminContext(), ORG_ID)).map((item) => item.id)).toEqual([
      INVITE_ID,
    ])
    expect(await useCase.execute(adminContext(), ORG_ID, 'all')).toHaveLength(2)
  })

  it('U16은 다른 이메일에 7일 초대를 만들고, 개인 조직을 팀으로 바꿔 감사 기록을 남긴다', async () => {
    const fakes = setup()
    const useCase = new CreateInvitation({ unitOfWork: fakes.unitOfWork, ids: fakes.ids })
    const result = await useCase.execute(adminContext(), ORG_ID, ' Guest+Test@Example.COM ', [
      'viewer',
      'editor',
    ])
    expect(result).toMatchObject({
      email: 'guest+test@example.com',
      roles: ['editor'],
      status: 'pending',
    })
    expect(fakes.state.organizations[0]?.kind).toBe('team')
    expect(fakes.state.auditEvents).toMatchObject([
      { action: 'invitation.created', details: { roles: ['editor'] } },
    ])
    await expect(
      useCase.execute(adminContext(), ORG_ID, 'Guest+Test@Example.COM', ['viewer']),
    ).rejects.toMatchObject({ code: 'INVITATION_EXISTS' })
    await expect(
      useCase.execute(adminContext(), ORG_ID, 'admin@example.com', ['viewer']),
    ).rejects.toMatchObject({ code: 'ALREADY_MEMBER' })
  })

  it('U16은 대기 초대 50개 한도를 적용한다', async () => {
    const fakes = setup()
    for (let index = 0; index < 50; index++) {
      addInvitation(fakes, { id: `invite-${index}`, email: `guest${index}@example.com` })
    }
    await expect(
      new CreateInvitation({ unitOfWork: fakes.unitOfWork, ids: fakes.ids }).execute(
        adminContext(),
        ORG_ID,
        'extra@example.com',
        ['viewer'],
      ),
    ).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' })
  })

  it('U16은 같은 이메일의 만료 초대를 취소하고, 새 초대를 발급한다', async () => {
    const fakes = setup()
    addInvitation(fakes)
    const at = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)
    const result = await new CreateInvitation({
      unitOfWork: fakes.unitOfWork,
      ids: fakes.ids,
    }).execute(adminContext(at), ORG_ID, 'guest@example.com', ['editor'])
    expect(result).toMatchObject({
      email: 'guest@example.com',
      roles: ['editor'],
      status: 'pending',
    })
    expect(result.id).not.toBe(INVITE_ID)
    expect(fakes.state.invitations.find((item) => item.id === INVITE_ID)?.status).toBe('revoked')
    expect(fakes.state.auditEvents).toMatchObject([
      { action: 'invitation.revoked', reason: 'expired_replaced' },
      { action: 'invitation.created' },
    ])
  })

  it('U16은 만료 초대 50개를 새 초대의 대기 한도에서 제외한다', async () => {
    const fakes = setup()
    for (let index = 0; index < 50; index++) {
      addInvitation(fakes, { id: `invite-${index}`, email: `expired${index}@example.com` })
    }
    const at = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)
    const result = await new CreateInvitation({
      unitOfWork: fakes.unitOfWork,
      ids: fakes.ids,
    }).execute(adminContext(at), ORG_ID, 'new@example.com', ['viewer'])
    expect(result.status).toBe('pending')
    expect(fakes.state.invitations.filter((item) => item.status === 'pending')).toHaveLength(51)
  })

  it('U16은 같은 이메일의 여러 계정 중 조직 구성원이 있으면, 초대를 거부한다', async () => {
    const fakes = setup()
    fakes.state.users.unshift({
      id: '00000000-0000-4000-8000-000000000103',
      clerkUserId: 'other-admin-email',
      email: 'admin@example.com',
      displayName: '다른 계정',
      profileSyncedAt: now,
      deletedAt: null,
    })
    await expect(
      new CreateInvitation({ unitOfWork: fakes.unitOfWork, ids: fakes.ids }).execute(
        adminContext(),
        ORG_ID,
        'admin@example.com',
        ['viewer'],
      ),
    ).rejects.toMatchObject({ code: 'ALREADY_MEMBER' })
    expect(fakes.state.invitations).toEqual([])
  })

  it('U16은 빈 이메일을 거부하고, 초대 행과 감사 기록을 만들지 않는다', async () => {
    const fakes = setup()
    await expect(
      new CreateInvitation({ unitOfWork: fakes.unitOfWork, ids: fakes.ids }).execute(
        adminContext(),
        ORG_ID,
        '   ',
        ['viewer'],
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(fakes.state.invitations).toEqual([])
    expect(fakes.state.auditEvents).toEqual([])
  })

  it('U17은 대기 초대만 취소하고 감사 기록을 남긴다', async () => {
    const fakes = setup()
    addInvitation(fakes)
    const useCase = new RevokeInvitation(fakes.unitOfWork)
    expect(await useCase.execute(adminContext(), ORG_ID, INVITE_ID)).toMatchObject({
      status: 'revoked',
    })
    expect(fakes.state.auditEvents).toMatchObject([{ action: 'invitation.revoked' }])
    await expect(useCase.execute(adminContext(), ORG_ID, INVITE_ID)).rejects.toMatchObject({
      code: 'INVITATION_NOT_PENDING',
    })
  })

  it('U17은 없는 초대 ID를 찾을 수 없다고 반환한다', async () => {
    const fakes = setup()
    await expect(
      new RevokeInvitation(fakes.unitOfWork).execute(adminContext(), ORG_ID, 'missing'),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('U15는 초대자를 찾을 수 없으면, 무결성 오류를 반환한다', async () => {
    const fakes = setup()
    addInvitation(fakes)
    fakes.state.users = fakes.state.users.filter((user) => user.id !== ADMIN_ID)
    await expect(
      new ListOrganizationInvitations(fakes.unitOfWork).execute(adminContext(), ORG_ID),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })

  it('U18은 확인된 이메일에 보낸 만료 전 초대만 반환한다', async () => {
    const fakes = setup()
    addInvitation(fakes)
    const useCase = new ListMyInvitations(fakes.unitOfWork)
    expect(await useCase.execute(guestContext())).toMatchObject([{ id: INVITE_ID }])
    expect(
      await useCase.execute(guestContext(new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000))),
    ).toEqual([])
    await expect(
      useCase.execute({ actor: { kind: 'anonymous' }, requestId: 'request-3', now }),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
  })

  it('U18은 확인된 이메일이 없으면, 초대 내용을 반환하지 않는다', async () => {
    const fakes = setup()
    addInvitation(fakes)
    const context = { ...guestContext(), actor: { ...guestContext().actor, verifiedEmail: null } }
    expect(await new ListMyInvitations(fakes.unitOfWork).execute(context)).toEqual([])
  })

  it('U19는 수락 시 신원 공급자의 현재 이메일을 다시 조회한다', async () => {
    const fakes = setup()
    addInvitation(fakes)
    fakes.identityProvider.profile = {
      verifiedEmail: 'other@example.com',
      displayName: '초대 사용자',
    }
    const useCase = new AcceptInvitation({
      unitOfWork: fakes.unitOfWork,
      identityProvider: fakes.identityProvider,
    })
    await expect(useCase.execute(guestContext(), INVITE_ID, 'clerk-guest')).rejects.toMatchObject({
      code: 'INVITATION_EMAIL_MISMATCH',
    })
    expect(fakes.state.memberships).toHaveLength(1)
  })

  it('U19와 U20은 현재 행위자와 다른 사용자의 Clerk ID를 거부한다', async () => {
    const fakes = setup()
    addInvitation(fakes)
    fakes.identityProvider.profile = { verifiedEmail: 'guest@example.com', displayName: null }
    await expect(
      new AcceptInvitation({
        unitOfWork: fakes.unitOfWork,
        identityProvider: fakes.identityProvider,
      }).execute(guestContext(), INVITE_ID, 'clerk-admin'),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
    await expect(
      new DeclineInvitation({
        unitOfWork: fakes.unitOfWork,
        identityProvider: fakes.identityProvider,
      }).execute(guestContext(), INVITE_ID, 'clerk-admin'),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
    expect(fakes.state.invitations[0]?.status).toBe('pending')
  })

  it('U19는 제거된 자격을 초대 역할로 다시 활성화하고, 감사 기록을 남긴다', async () => {
    const fakes = setup()
    addInvitation(fakes)
    fakes.state.memberships.push({
      organizationId: ORG_ID,
      userId: GUEST_ID,
      roles: ['editor'],
      status: 'removed',
      joinedAt: now,
    })
    fakes.identityProvider.profile = {
      verifiedEmail: 'guest@example.com',
      displayName: '초대 사용자',
    }
    const result = await new AcceptInvitation({
      unitOfWork: fakes.unitOfWork,
      identityProvider: fakes.identityProvider,
    }).execute(guestContext(), INVITE_ID, 'clerk-guest')
    expect(result.organization.id).toBe(ORG_ID)
    expect(fakes.state.memberships.find((member) => member.userId === GUEST_ID)).toMatchObject({
      status: 'active',
      roles: ['viewer'],
    })
    expect(fakes.state.auditEvents).toMatchObject([
      { action: 'invitation.accepted', details: { userId: GUEST_ID, roles: ['viewer'] } },
    ])
  })

  it('U19는 기존 자격이 없는 사용자의 자격을 새로 만든다', async () => {
    const fakes = setup()
    addInvitation(fakes)
    fakes.identityProvider.profile = { verifiedEmail: 'guest@example.com', displayName: null }
    await new AcceptInvitation({
      unitOfWork: fakes.unitOfWork,
      identityProvider: fakes.identityProvider,
    }).execute(guestContext(), INVITE_ID, 'clerk-guest')
    expect(fakes.state.memberships.find((member) => member.userId === GUEST_ID)).toMatchObject({
      status: 'active',
      roles: ['viewer'],
    })
  })

  it('U20은 초대 이메일과 같은 사용자의 대기 초대만 거절한다', async () => {
    const fakes = setup()
    addInvitation(fakes)
    fakes.identityProvider.profile = { verifiedEmail: 'guest@example.com', displayName: null }
    const useCase = new DeclineInvitation({
      unitOfWork: fakes.unitOfWork,
      identityProvider: fakes.identityProvider,
    })
    expect(await useCase.execute(guestContext(), INVITE_ID, 'clerk-guest')).toMatchObject({
      status: 'declined',
    })
    expect(fakes.state.auditEvents).toMatchObject([{ action: 'invitation.declined' }])
    await expect(useCase.execute(guestContext(), INVITE_ID, 'clerk-guest')).rejects.toMatchObject({
      code: 'INVITATION_NOT_PENDING',
    })
  })

  it('U19는 만료, 처리 완료, 이미 활성 구성원인 초대를 구분한다', async () => {
    const fakes = setup()
    addInvitation(fakes)
    fakes.identityProvider.profile = { verifiedEmail: 'guest@example.com', displayName: null }
    const useCase = new AcceptInvitation({
      unitOfWork: fakes.unitOfWork,
      identityProvider: fakes.identityProvider,
    })
    await expect(
      useCase.execute(
        guestContext(new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)),
        INVITE_ID,
        'clerk-guest',
      ),
    ).rejects.toMatchObject({ code: 'INVITATION_EXPIRED' })
    fakes.state.invitations[0] = { ...fakes.state.invitations[0]!, status: 'revoked' }
    await expect(useCase.execute(guestContext(), INVITE_ID, 'clerk-guest')).rejects.toMatchObject({
      code: 'INVITATION_NOT_PENDING',
    })
    fakes.state.invitations[0] = { ...fakes.state.invitations[0]!, status: 'pending' }
    fakes.state.memberships.push({
      organizationId: ORG_ID,
      userId: GUEST_ID,
      roles: ['viewer'],
      status: 'active',
      joinedAt: now,
    })
    await expect(useCase.execute(guestContext(), INVITE_ID, 'clerk-guest')).rejects.toMatchObject({
      code: 'ALREADY_MEMBER',
    })
  })

  it('U20은 확인된 이메일이 다르면, 초대를 거절하지 않는다', async () => {
    const fakes = setup()
    addInvitation(fakes)
    fakes.identityProvider.profile = { verifiedEmail: 'different@example.com', displayName: null }
    await expect(
      new DeclineInvitation({
        unitOfWork: fakes.unitOfWork,
        identityProvider: fakes.identityProvider,
      }).execute(guestContext(), INVITE_ID, 'clerk-guest'),
    ).rejects.toMatchObject({ code: 'INVITATION_EMAIL_MISMATCH' })
    expect(fakes.state.invitations[0]?.status).toBe('pending')
  })

  it('U19와 U20은 신원 공급자 오류를 503 코드로 반환하고, 초대를 유지한다', async () => {
    const fakes = setup()
    addInvitation(fakes)
    const identityProvider = {
      verifiedProfile: async () => {
        throw new Error('provider unavailable')
      },
    }
    await expect(
      new AcceptInvitation({ unitOfWork: fakes.unitOfWork, identityProvider }).execute(
        guestContext(),
        INVITE_ID,
        'clerk-guest',
      ),
    ).rejects.toMatchObject({ code: 'IDENTITY_PROVIDER_UNAVAILABLE' })
    await expect(
      new DeclineInvitation({ unitOfWork: fakes.unitOfWork, identityProvider }).execute(
        guestContext(),
        INVITE_ID,
        'clerk-guest',
      ),
    ).rejects.toMatchObject({ code: 'IDENTITY_PROVIDER_UNAVAILABLE' })
    expect(fakes.state.invitations[0]?.status).toBe('pending')
  })

  it('U21은 감사 기록에 origin audit만 표시하고, 관리 권한을 확인한다', async () => {
    const fakes = setup()
    addInvitation(fakes)
    await new RevokeInvitation(fakes.unitOfWork).execute(adminContext(), ORG_ID, INVITE_ID)
    const useCase = new ListAuditEvents(fakes.unitOfWork)
    expect(await useCase.execute(adminContext(), ORG_ID, { limit: 10 })).toMatchObject([
      { action: 'invitation.revoked', origin: 'audit', target: { label: 'guest@example.com' } },
    ])
    await expect(useCase.execute(guestContext(), ORG_ID, { limit: 10 })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
  })

  it('U21은 잘못된 기간과 100개를 넘는 목록 크기를 거부한다', async () => {
    const fakes = setup()
    const useCase = new ListAuditEvents(fakes.unitOfWork)
    await expect(useCase.execute(adminContext(), ORG_ID, { limit: 101 })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
    await expect(
      useCase.execute(adminContext(), ORG_ID, {
        limit: 10,
        from: new Date('2026-09-03T00:00:00.000Z'),
        to: now,
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })

  it('U21은 조직과 구성원 대상의 현재 이름을 조회해 표시한다', async () => {
    const fakes = setup()
    await new CreateInvitation({ unitOfWork: fakes.unitOfWork, ids: fakes.ids }).execute(
      adminContext(),
      ORG_ID,
      'other@example.com',
      ['viewer'],
    )
    const { RenameOrganization } =
      await import('@/application/platform/use-cases/organizations/rename-organization')
    await new RenameOrganization(fakes.unitOfWork).execute(adminContext(), ORG_ID, '새 조직')
    const events = await new ListAuditEvents(fakes.unitOfWork).execute(adminContext(), ORG_ID, {
      limit: 10,
    })
    expect(events.find((event) => event.action === 'organization.renamed')?.target.label).toBe(
      '새 조직',
    )
    expect(events.find((event) => event.action === 'invitation.created')?.target.label).toBe(
      'other@example.com',
    )
  })

  it('U21은 구성원과 사용자 이름, 시스템 행위자, 아직 없는 대상 이름을 구분한다', async () => {
    const fakes = setup()
    const base = {
      organizationId: ORG_ID,
      actor: { kind: 'user' as const, userId: ADMIN_ID },
      requestId: 'request-1',
      beforeRevisionId: null,
      afterRevisionId: null,
      reason: null,
      details: {},
      occurredAt: now,
    }
    fakes.state.auditEvents.push(
      {
        ...base,
        action: 'membership.removed',
        target: { type: 'membership', id: `${ORG_ID}:${GUEST_ID}` },
      },
      {
        ...base,
        actor: { kind: 'system', source: 'clerk_webhook' },
        action: 'user.deleted',
        target: { type: 'user', id: GUEST_ID },
      },
      { ...base, action: 'project.created', target: { type: 'project', id: 'missing-project' } },
    )
    const events = await new ListAuditEvents(fakes.unitOfWork).execute(adminContext(), ORG_ID, {
      limit: 10,
    })
    expect(events.find((event) => event.action === 'membership.removed')?.target.label).toBe(
      '초대 사용자',
    )
    expect(events.find((event) => event.action === 'user.deleted')).toMatchObject({
      actor: { kind: 'system', source: 'clerk_webhook' },
      target: { label: '초대 사용자' },
    })
    expect(events.find((event) => event.action === 'project.created')?.target.label).toBeNull()
  })
})
