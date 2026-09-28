import { describe, expect, it } from 'vitest'
import {
  GrantPricePublisher,
  RevokePricePublisher,
  ListPlatformRoles,
} from '@/application/platform/use-cases/platform-roles/roles'
import type { RequestContext } from '@/application/platform/request-context'
import { createIdentityFakes } from '../../../../../support/platform-identity-fakes'

const now = new Date('2026-09-28T00:00:00.000Z')
const adminId = '00000000-0000-4000-8000-000000000101'
const targetId = '00000000-0000-4000-8000-000000000102'
const context = (): RequestContext => ({
  actor: {
    kind: 'user',
    userId: adminId,
    verifiedEmail: null,
    memberships: [],
    platformRoles: ['platform_admin'],
  },
  requestId: 'role-request',
  now,
})
function setup() {
  const f = createIdentityFakes()
  for (const [id, email] of [
    [adminId, 'admin@example.com'],
    [targetId, 'publisher@example.com'],
  ]) {
    f.state.users.push({
      id: id!,
      email: email!,
      clerkUserId: 'clerk-' + id,
      displayName: '등록 사용자',
      profileSyncedAt: now,
      deletedAt: null,
    })
  }
  f.state.platformRoles.push({
    userId: adminId,
    role: 'platform_admin',
    source: 'environment',
    grantedBy: null,
    grantedAt: now,
  })
  return {
    f,
    grant: new GrantPricePublisher(f.unitOfWork),
    revoke: new RevokePricePublisher(f.unitOfWork),
    list: new ListPlatformRoles(f.unitOfWork),
  }
}
const input = { role: 'price_publisher' as const, reason: '가격 검토 담당자 지정' }

describe('가격 발행자 역할의 관리', () => {
  it('UUID의 대소문자가 달라도 같은 사용자를 같은 잠금 순서로 처리한다', async () => {
    const { f, grant } = setup()
    const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    f.state.users.push({ ...f.state.users[1]!, id, clerkUserId: 'other-clerk' })
    expect((await grant.execute(context(), id.toUpperCase(), input)).user.id).toBe(id)
    expect(f.state.platformRoles.find((row) => row.userId === id)?.role).toBe('price_publisher')
  })

  it('같은 역할의 부여·회수는 중복 역할과 감사를 만들지 않는다', async () => {
    const { f, grant, revoke } = setup()
    const first = await grant.execute(context(), targetId, input)
    expect(await grant.execute(context(), targetId, input)).toEqual(first)
    expect(f.state.platformRoles.filter((row) => row.userId === targetId)).toHaveLength(1)
    expect(f.state.auditEvents).toMatchObject([
      { organizationId: null, action: 'platform_role.granted', reason: input.reason },
    ])
    const removed = await revoke.execute(context(), targetId, input)
    expect(await revoke.execute(context(), targetId, input)).toEqual(removed)
    expect(f.state.platformRoles.filter((row) => row.userId === targetId)).toHaveLength(0)
    expect(f.state.auditEvents.map((event) => event.action)).toEqual([
      'platform_role.granted',
      'platform_role.revoked',
    ])
  })
  it('요청 행위자의 과거 역할 대신 현재 DB의 관리자 역할을 확인한다', async () => {
    const { f, grant } = setup()
    f.state.platformRoles = []
    await expect(grant.execute(context(), targetId, input)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    expect(f.state.auditEvents).toHaveLength(0)
  })
  it('미등록·삭제 사용자의 부여를 거부하고 Clerk 계정 생성과 조회를 수행하지 않는다', async () => {
    const { f, grant } = setup()
    await expect(grant.execute(context(), 'missing', input)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
    f.state.users[1] = { ...f.state.users[1]!, deletedAt: now }
    await expect(grant.execute(context(), targetId, input)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
    expect(f.identityProvider.calls).toBe(0)
  })
  it('price_publisher만 수동으로 변경하고 환경 설정의 역할은 유지한다', async () => {
    const { f, grant, revoke } = setup()
    await expect(
      grant.execute(context(), targetId, { ...input, role: 'platform_admin' }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    f.state.platformRoles.push({
      userId: targetId,
      role: 'price_publisher',
      source: 'environment',
      grantedBy: null,
      grantedAt: now,
    })
    await revoke.execute(context(), targetId, input)
    expect(f.state.platformRoles.find((row) => row.userId === targetId)?.source).toBe('environment')
    expect(f.state.auditEvents).toHaveLength(0)
  })
  it('이유는 비어 있거나 500자를 넘으면 거부한다', async () => {
    const { grant } = setup()
    for (const reason of ['', ' ', 'x'.repeat(501)])
      await expect(grant.execute(context(), targetId, { ...input, reason })).rejects.toMatchObject({
        code: 'VALIDATION_FAILED',
      })
  })
  it('목록은 정확한 등록 이메일 또는 ID만 조회하고 Clerk ID와 조직 자료를 반환하지 않는다', async () => {
    const { f, list, grant } = setup()
    await grant.execute(context(), targetId, input)
    expect(await list.execute(context(), { email: 'PUBLISHER@example.com' })).toMatchObject({
      items: [
        {
          user: { id: targetId, email: 'publisher@example.com' },
          roles: [{ role: 'price_publisher', source: 'admin' }],
        },
      ],
      nextCursor: null,
    })
    expect((await list.execute(context(), { userId: targetId })).items).toHaveLength(1)
    await expect(list.execute(context(), { email: 'publisher' })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
    await expect(list.execute(context(), {})).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(JSON.stringify(await list.execute(context(), { userId: targetId }))).not.toContain(
      'clerk-',
    )
    expect(f.identityProvider.calls).toBe(0)
  })
})
