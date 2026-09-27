import { describe, expect, it } from 'vitest'
import { EnsureCurrentUser } from '@/application/platform/use-cases/identity/ensure-current-user'
import type { RequestContext } from '@/application/platform/request-context'
import { createIdentityFakes } from '../../../../../support/platform-identity-fakes'

const now = new Date('2026-09-01T00:00:00.000Z')
const context = (at = now): RequestContext => ({
  actor: { kind: 'registration_required', clerkUserId: 'clerk-user-1' },
  requestId: 'request-1',
  now: at,
})

function setup(platformAdminEmails: readonly string[] = []) {
  const fakes = createIdentityFakes()
  const useCase = new EnsureCurrentUser({
    unitOfWork: fakes.unitOfWork,
    identityProvider: fakes.identityProvider,
    ids: fakes.ids,
    platformAdminEmails,
  })
  return { fakes, useCase }
}

describe('EnsureCurrentUser', () => {
  it('익명 요청과 로그인한 Clerk ID가 다른 요청을 거부한다', async () => {
    const { useCase } = setup()
    await expect(
      useCase.execute(
        { actor: { kind: 'anonymous' }, requestId: 'request-1', now },
        'clerk-user-1',
      ),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
    await expect(useCase.execute(context(), 'clerk-user-2')).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    })
  })

  it('삭제 처리된 계정과 기존 사용자가 다른 Clerk ID를 생성하는 요청을 거부한다', async () => {
    const { fakes, useCase } = setup()
    await useCase.execute(context(), 'clerk-user-1')
    fakes.state.users[0] = { ...fakes.state.users[0]!, deletedAt: now }
    await expect(useCase.execute(context(), 'clerk-user-1')).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    })
    const otherActor: RequestContext = {
      actor: {
        kind: 'user',
        userId: fakes.state.users[0]!.id,
        verifiedEmail: null,
        memberships: [],
        platformRoles: [],
      },
      requestId: 'request-2',
      now,
    }
    await expect(useCase.execute(otherActor, 'clerk-user-2')).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    })
  })

  it('첫 요청은 사용자, 개인 조직, 관리자 자격, 사용량 행과 감사 기록을 함께 만든다', async () => {
    const { fakes, useCase } = setup()
    const result = await useCase.execute(context(), 'clerk-user-1')
    expect(result).toMatchObject({ created: true, me: { provisioned: true } })
    expect(fakes.state.users).toHaveLength(1)
    expect(fakes.state.organizations).toMatchObject([{ name: '내 조직', kind: 'personal' }])
    expect(fakes.state.memberships).toMatchObject([{ roles: ['admin'], status: 'active' }])
    expect(fakes.state.usage).toMatchObject([{ revisionCount: 0, storedBytes: 0 }])
    expect(fakes.state.auditEvents).toMatchObject([
      { action: 'organization.created', details: { kind: 'personal' }, requestId: 'request-1' },
    ])
  })

  it('동시에 생성하다 고유 제약이 충돌하면, 기존 계정을 반환한다', async () => {
    const { fakes, useCase } = setup()
    const first = await useCase.execute(context(), 'clerk-user-1')
    const second = await useCase.execute(context(), 'clerk-user-1')
    expect(first.created).toBe(true)
    expect(second.created).toBe(false)
    expect(second.me.user?.id).toBe(first.me.user?.id)
    expect(fakes.state.organizations).toHaveLength(1)
    expect(fakes.state.auditEvents).toHaveLength(1)
  })

  it('프로필은 24시간이 지난 경우에만 다시 조회해 갱신한다', async () => {
    const { fakes, useCase } = setup()
    await useCase.execute(context(), 'clerk-user-1')
    fakes.identityProvider.profile = { verifiedEmail: 'new@example.com', displayName: '새 이름' }
    await useCase.execute(
      context(new Date(now.getTime() + 24 * 60 * 60 * 1000 - 1)),
      'clerk-user-1',
    )
    expect(fakes.identityProvider.calls).toBe(1)
    expect(fakes.state.users[0]?.email).toBe('owner@example.com')
    await useCase.execute(context(new Date(now.getTime() + 24 * 60 * 60 * 1000)), 'clerk-user-1')
    expect(fakes.identityProvider.calls).toBe(2)
    expect(fakes.state.users[0]).toMatchObject({ email: 'new@example.com', displayName: '새 이름' })
  })

  it('환경 변수 이메일에 따라 플랫폼 관리자 역할을 부여하고, 제외하면 환경 출처 역할만 회수한다', async () => {
    const { fakes } = setup()
    const grant = new EnsureCurrentUser({
      unitOfWork: fakes.unitOfWork,
      identityProvider: fakes.identityProvider,
      ids: fakes.ids,
      platformAdminEmails: ['owner@example.com'],
    })
    await grant.execute(context(), 'clerk-user-1')
    expect(fakes.state.platformRoles).toMatchObject([
      { role: 'platform_admin', source: 'environment' },
    ])
    const revoke = new EnsureCurrentUser({
      unitOfWork: fakes.unitOfWork,
      identityProvider: fakes.identityProvider,
      ids: fakes.ids,
      platformAdminEmails: [],
    })
    await revoke.execute(context(new Date(now.getTime() + 24 * 60 * 60 * 1000)), 'clerk-user-1')
    expect(fakes.state.platformRoles).toEqual([])
    expect(fakes.state.auditEvents.map((event) => event.action)).toEqual([
      'organization.created',
      'platform_role.granted',
      'platform_role.revoked',
    ])
  })

  it('확인된 이메일이 없으면, 플랫폼 관리자 역할을 부여하지 않는다', async () => {
    const { fakes, useCase } = setup(['owner@example.com'])
    fakes.identityProvider.profile = { verifiedEmail: null, displayName: null }
    await useCase.execute(context(), 'clerk-user-1')
    expect(fakes.state.platformRoles).toEqual([])
  })

  it('신원 공급자를 사용할 수 없으면, 계정을 만들지 않고 503 코드를 반환한다', async () => {
    const { fakes } = setup()
    const useCase = new EnsureCurrentUser({
      unitOfWork: fakes.unitOfWork,
      identityProvider: {
        verifiedProfile: async () => {
          throw new Error('provider unavailable')
        },
      },
      ids: fakes.ids,
      platformAdminEmails: [],
    })
    await expect(useCase.execute(context(), 'clerk-user-1')).rejects.toMatchObject({
      code: 'IDENTITY_PROVIDER_UNAVAILABLE',
    })
    expect(fakes.state.users).toEqual([])
  })

  it('기존 사용자 행과 다른 사용자 행위자의 갱신 요청을 거부한다', async () => {
    const { fakes, useCase } = setup()
    await useCase.execute(context(), 'clerk-user-1')
    const wrong: RequestContext = {
      actor: {
        kind: 'user',
        userId: '00000000-0000-4000-8000-000000000999',
        verifiedEmail: null,
        memberships: [],
        platformRoles: [],
      },
      requestId: 'request-2',
      now,
    }
    await expect(useCase.execute(wrong, 'clerk-user-1')).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    })
    expect(fakes.state.users).toHaveLength(1)
  })
})
