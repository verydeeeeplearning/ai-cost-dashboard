import { describe, expect, it } from 'vitest'
import { ListMyOrganizations } from '@/application/platform/use-cases/organizations/list-my-organizations'
import { RenameOrganization } from '@/application/platform/use-cases/organizations/rename-organization'
import { ListMembers } from '@/application/platform/use-cases/organizations/list-members'
import { ChangeMemberRoles } from '@/application/platform/use-cases/organizations/change-member-roles'
import { RemoveMember } from '@/application/platform/use-cases/organizations/remove-member'
import type { RequestContext } from '@/application/platform/request-context'
import type {
  IdentityTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { OrganizationRole } from '@/domain/platform/access/roles'
import { createIdentityFakes } from '../../../../../support/platform-identity-fakes'

const ORG_ID = '00000000-0000-4000-8000-000000000201'
const OTHER_ORG_ID = '00000000-0000-4000-8000-000000000202'
const ADMIN_ID = '00000000-0000-4000-8000-000000000101'
const EDITOR_ID = '00000000-0000-4000-8000-000000000102'
const now = new Date('2026-09-01T00:00:00.000Z')

function setup() {
  const fakes = createIdentityFakes()
  fakes.state.users.push(
    {
      id: ADMIN_ID,
      clerkUserId: 'admin',
      email: 'admin@example.com',
      displayName: '관리자',
      profileSyncedAt: now,
      deletedAt: null,
    },
    {
      id: EDITOR_ID,
      clerkUserId: 'editor',
      email: 'editor@example.com',
      displayName: '편집자',
      profileSyncedAt: now,
      deletedAt: null,
    },
  )
  fakes.state.organizations.push(
    { id: ORG_ID, name: '첫 조직', kind: 'team', createdBy: ADMIN_ID, createdAt: now },
    { id: OTHER_ORG_ID, name: '다른 조직', kind: 'team', createdBy: ADMIN_ID, createdAt: now },
  )
  fakes.state.memberships.push(
    { organizationId: ORG_ID, userId: ADMIN_ID, roles: ['admin'], status: 'active', joinedAt: now },
    {
      organizationId: ORG_ID,
      userId: EDITOR_ID,
      roles: ['editor'],
      status: 'active',
      joinedAt: new Date(now.getTime() + 1000),
    },
  )
  return fakes
}

function context(
  userId = ADMIN_ID,
  roles: readonly OrganizationRole[] = ['admin'],
): RequestContext {
  return {
    actor: {
      kind: 'user',
      userId,
      verifiedEmail: 'user@example.com',
      memberships: [{ organizationId: ORG_ID, roles }],
      platformRoles: [],
    },
    requestId: 'request-1',
    now,
  }
}

describe('조직과 구성원 유스케이스', () => {
  it('U10은 활성 자격의 조직을 가입 순서로 반환한다', async () => {
    const fakes = setup()
    const items = await new ListMyOrganizations(fakes.unitOfWork).execute(context())
    expect(items).toMatchObject([{ id: ORG_ID, roles: ['admin'], memberCount: 2 }])
    expect(items[0]?.permissions).toContain('membership.manage')
  })

  it('U10은 익명 행위자의 조직 목록을 반환하지 않는다', async () => {
    const fakes = setup()
    await expect(
      new ListMyOrganizations(fakes.unitOfWork).execute({
        actor: { kind: 'anonymous' },
        requestId: 'request-2',
        now,
      }),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
  })

  it('U11은 조직 이름을 정규화하고 감사 기록을 남긴다', async () => {
    const fakes = setup()
    const result = await new RenameOrganization(fakes.unitOfWork).execute(
      context(),
      ORG_ID,
      ' 새 조직 ',
    )
    expect(result.name).toBe('새 조직')
    expect(fakes.state.organizations[0]?.name).toBe('새 조직')
    expect(fakes.state.auditEvents).toMatchObject([{ action: 'organization.renamed', details: {} }])
    await expect(
      new RenameOrganization(fakes.unitOfWork).execute(context(), ORG_ID, '   '),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })

  it('U11은 감사 기록이 실패하면 조직 이름 변경을 되돌린다', async () => {
    const fakes = setup()
    const unitOfWork: UnitOfWork<IdentityTransactionalPorts> = {
      run: (work) =>
        fakes.unitOfWork.run((tx) =>
          work({
            ...tx,
            audit: {
              ...tx.audit,
              append: async () => {
                throw new Error('감사 기록 실패')
              },
            },
          }),
        ),
    }

    await expect(
      new RenameOrganization(unitOfWork).execute(context(), ORG_ID, '변경'),
    ).rejects.toThrow('감사 기록 실패')
    expect(fakes.state.organizations[0]?.name).toBe('첫 조직')
    expect(fakes.state.auditEvents).toEqual([])
  })

  it('U11과 U12는 다른 조직은 404, 같은 조직의 권한 부족은 403, 익명은 401이다', async () => {
    const fakes = setup()
    for (const action of [
      (ctx: RequestContext, orgId: string) =>
        new RenameOrganization(fakes.unitOfWork).execute(ctx, orgId, '변경'),
      (ctx: RequestContext, orgId: string) => new ListMembers(fakes.unitOfWork).execute(ctx, orgId),
    ]) {
      await expect(action(context(), OTHER_ORG_ID)).rejects.toMatchObject({ code: 'NOT_FOUND' })
      await expect(action(context(EDITOR_ID, ['editor']), ORG_ID)).rejects.toMatchObject({
        code: 'FORBIDDEN',
      })
      await expect(
        action({ actor: { kind: 'anonymous' }, requestId: 'request-1', now }, ORG_ID),
      ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
    }
  })

  it('U12는 활성 구성원의 이름, 이메일, 역할과 본인 여부를 반환한다', async () => {
    const fakes = setup()
    const members = await new ListMembers(fakes.unitOfWork).execute(context(), ORG_ID)
    expect(members).toMatchObject([
      { user: { id: ADMIN_ID, email: 'admin@example.com' }, roles: ['admin'], isSelf: true },
      { user: { id: EDITOR_ID, email: 'editor@example.com' }, roles: ['editor'], isSelf: false },
    ])
  })

  it('U13은 마지막 관리자의 역할 제거를 거부하고, 다른 구성원의 역할 변경을 기록한다', async () => {
    const fakes = setup()
    const useCase = new ChangeMemberRoles(fakes.unitOfWork)
    await expect(useCase.execute(context(), ORG_ID, ADMIN_ID, ['viewer'])).rejects.toMatchObject({
      code: 'LAST_ADMIN_REQUIRED',
    })
    expect(fakes.state.auditEvents).toEqual([])
    const changed = await useCase.execute(context(), ORG_ID, EDITOR_ID, [
      'viewer',
      'budget_approver',
    ])
    expect(changed.roles).toEqual(['budget_approver'])
    expect(fakes.state.auditEvents).toMatchObject([
      {
        action: 'membership.roles_changed',
        details: {
          userId: EDITOR_ID,
          rolesBefore: ['editor'],
          rolesAfter: ['budget_approver'],
          cause: 'admin',
        },
      },
    ])
  })

  it('U14는 마지막 관리자의 제거를 거부하고, 일반 구성원의 본인 탈퇴를 허용한다', async () => {
    const fakes = setup()
    const useCase = new RemoveMember(fakes.unitOfWork)
    await expect(useCase.execute(context(), ORG_ID, ADMIN_ID)).rejects.toMatchObject({
      code: 'LAST_ADMIN_REQUIRED',
    })
    const removed = await useCase.execute(context(EDITOR_ID, ['editor']), ORG_ID, EDITOR_ID)
    expect(removed).toEqual({ removed: true, selfRemoval: true })
    expect(fakes.state.memberships.find((member) => member.userId === EDITOR_ID)?.status).toBe(
      'removed',
    )
    expect(fakes.state.auditEvents).toMatchObject([
      { action: 'membership.removed', details: { userId: EDITOR_ID, selfRemoval: true } },
    ])
  })

  it('U13과 U14는 조직 범위와 권한을 구분한다', async () => {
    const fakes = setup()
    const actions = [
      (ctx: RequestContext, organizationId: string) =>
        new ChangeMemberRoles(fakes.unitOfWork).execute(ctx, organizationId, EDITOR_ID, ['viewer']),
      (ctx: RequestContext, organizationId: string) =>
        new RemoveMember(fakes.unitOfWork).execute(ctx, organizationId, ADMIN_ID),
    ]
    for (const action of actions) {
      await expect(action(context(), OTHER_ORG_ID)).rejects.toMatchObject({ code: 'NOT_FOUND' })
      await expect(action(context(EDITOR_ID, ['editor']), ORG_ID)).rejects.toMatchObject({
        code: 'FORBIDDEN',
      })
      await expect(
        action({ actor: { kind: 'anonymous' }, requestId: 'request-2', now }, ORG_ID),
      ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
    }
  })

  it('요청 문맥의 관리자 역할이 DB에서 바뀌었으면, 이름 변경을 거부한다', async () => {
    const fakes = setup()
    fakes.state.memberships[0] = { ...fakes.state.memberships[0]!, roles: ['editor'] }
    await expect(
      new RenameOrganization(fakes.unitOfWork).execute(context(), ORG_ID, '변경'),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(fakes.state.organizations[0]?.name).toBe('첫 조직')
  })

  it('U13과 U14는 없는 구성원 대상을 404로 반환한다', async () => {
    const fakes = setup()
    const missing = '00000000-0000-4000-8000-000000000999'
    await expect(
      new ChangeMemberRoles(fakes.unitOfWork).execute(context(), ORG_ID, missing, ['viewer']),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      new RemoveMember(fakes.unitOfWork).execute(context(), ORG_ID, missing),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(fakes.state.auditEvents).toEqual([])
  })

  it('U12는 구성원 자격의 사용자 행이 없으면, 무결성 오류를 반환한다', async () => {
    const fakes = setup()
    fakes.state.users = fakes.state.users.filter((user) => user.id !== EDITOR_ID)
    await expect(
      new ListMembers(fakes.unitOfWork).execute(context(), ORG_ID),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
})
