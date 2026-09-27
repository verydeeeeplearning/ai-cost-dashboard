import { describe, expect, it } from 'vitest'
import { GetCurrentUser } from '@/application/platform/use-cases/identity/get-current-user'
import type { RequestContext } from '@/application/platform/request-context'
import { createIdentityFakes } from '../../../../../support/platform-identity-fakes'

const now = new Date('2026-09-01T00:00:00.000Z')

describe('GetCurrentUser', () => {
  it('익명 요청과 로그인한 Clerk ID가 다른 요청을 거부한다', async () => {
    const fakes = createIdentityFakes()
    const useCase = new GetCurrentUser(fakes.unitOfWork)
    await expect(
      useCase.execute(
        { actor: { kind: 'anonymous' }, requestId: 'request-1', now },
        'clerk-user-1',
      ),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
    await expect(
      useCase.execute(
        {
          actor: { kind: 'registration_required', clerkUserId: 'clerk-user-1' },
          requestId: 'request-1',
          now,
        },
        'clerk-user-2',
      ),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
  })

  it('사용자 행이 없으면, 미등록 상태와 빈 목록을 반환한다', async () => {
    const fakes = createIdentityFakes()
    const context: RequestContext = {
      actor: { kind: 'registration_required', clerkUserId: 'clerk-user-1' },
      requestId: 'request-1',
      now,
    }
    const result = await new GetCurrentUser(fakes.unitOfWork).execute(context, 'clerk-user-1')
    expect(result).toEqual({
      provisioned: false,
      user: null,
      organizations: [],
      platformRoles: [],
      pendingInvitationCount: 0,
    })
  })

  it('등록한 사용자에게 조직 역할과 권한, 플랫폼 역할을 반환한다', async () => {
    const fakes = createIdentityFakes()
    const context: RequestContext = {
      actor: { kind: 'registration_required', clerkUserId: 'clerk-user-1' },
      requestId: 'request-1',
      now,
    }
    const { EnsureCurrentUser } =
      await import('@/application/platform/use-cases/identity/ensure-current-user')
    await new EnsureCurrentUser({
      unitOfWork: fakes.unitOfWork,
      identityProvider: fakes.identityProvider,
      ids: fakes.ids,
      platformAdminEmails: ['owner@example.com'],
    }).execute(context, 'clerk-user-1')
    const result = await new GetCurrentUser(fakes.unitOfWork).execute(context, 'clerk-user-1')
    expect(result).toMatchObject({
      provisioned: true,
      user: { email: 'owner@example.com' },
      organizations: [{ name: '내 조직', roles: ['admin'], memberCount: 1 }],
      platformRoles: ['platform_admin'],
      pendingInvitationCount: 0,
    })
    expect(result.organizations[0]?.permissions).toContain('membership.manage')
  })

  it('삭제 처리된 사용자 행은 계정 정보를 반환하지 않는다', async () => {
    const fakes = createIdentityFakes()
    fakes.state.users.push({
      id: '00000000-0000-4000-8000-000000000101',
      clerkUserId: 'clerk-user-1',
      email: null,
      displayName: null,
      profileSyncedAt: now,
      deletedAt: now,
    })
    const result = await new GetCurrentUser(fakes.unitOfWork).execute(
      {
        actor: { kind: 'registration_required', clerkUserId: 'clerk-user-1' },
        requestId: 'request-1',
        now,
      },
      'clerk-user-1',
    )
    expect(result.provisioned).toBe(false)
    expect(result.user).toBeNull()
  })

  it('사용자 행위자가 다른 Clerk ID의 계정을 조회하면, 거부한다', async () => {
    const fakes = createIdentityFakes()
    fakes.state.users.push({
      id: '00000000-0000-4000-8000-000000000101',
      clerkUserId: 'clerk-user-1',
      email: 'owner@example.com',
      displayName: '관리자',
      profileSyncedAt: now,
      deletedAt: null,
    })
    await expect(
      new GetCurrentUser(fakes.unitOfWork).execute(
        {
          actor: {
            kind: 'user',
            userId: '00000000-0000-4000-8000-000000000102',
            verifiedEmail: null,
            memberships: [],
            platformRoles: [],
          },
          requestId: 'request-1',
          now,
        },
        'clerk-user-1',
      ),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
  })
})
