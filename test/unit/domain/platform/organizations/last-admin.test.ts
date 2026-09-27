import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  changeMembershipRoles,
  leaveOrganization,
  promoteEarliestActiveMember,
  removeMembership,
  type Membership,
} from '@/domain/platform/organizations/membership'

const joinedAt = new Date('2026-09-01T00:00:00.000Z')
const members: readonly Membership[] = [
  {
    organizationId: 'org-1',
    userId: 'admin-1',
    roles: ['admin'],
    status: 'active',
    joinedAt,
  },
  {
    organizationId: 'org-1',
    userId: 'editor-1',
    roles: ['editor'],
    status: 'active',
    joinedAt: new Date('2026-09-02T00:00:00.000Z'),
  },
]

describe('마지막 관리자 보호', () => {
  it('유일한 관리자의 역할 제거, 구성원 제거, 탈퇴를 거부한다', () => {
    for (const change of [
      () => changeMembershipRoles(members, 'admin-1', ['editor']),
      () => removeMembership(members, 'admin-1'),
      () => leaveOrganization(members, 'admin-1'),
    ]) {
      expect(change).toThrowError(expect.objectContaining({ code: 'LAST_ADMIN_REQUIRED' }))
    }
    expect(members[0]).toMatchObject({ status: 'active', roles: ['admin'] })
  })

  it('관리자가 2명이면, 1명의 변경을 허용한다', () => {
    const twoAdmins = changeMembershipRoles(members, 'editor-1', ['admin'])
    expect(changeMembershipRoles(twoAdmins, 'admin-1', ['editor'])[0]?.roles).toEqual(['editor'])
    expect(removeMembership(twoAdmins, 'admin-1')[0]?.status).toBe('removed')
    expect(leaveOrganization(twoAdmins, 'admin-1')[0]?.status).toBe('removed')
  })

  it('허용된 변경을 어떤 순서로 적용해도, 활성 관리자가 1명 이상 남는다', () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.integer({ min: 0, max: 2 }), fc.boolean()), {
          minLength: 1,
          maxLength: 30,
        }),
        (changes) => {
          let current: readonly Membership[] = [
            members[0]!,
            members[1]!,
            {
              ...members[1]!,
              userId: 'admin-2',
              roles: ['admin'],
            },
          ]
          for (const [index, remove] of changes) {
            const target = current[index]!
            if (target.status === 'removed') continue
            try {
              current = remove
                ? removeMembership(current, target.userId)
                : changeMembershipRoles(current, target.userId, ['viewer'])
            } catch (error) {
              expect(error).toMatchObject({ code: 'LAST_ADMIN_REQUIRED' })
            }
            expect(
              current.filter(
                (member) => member.status === 'active' && member.roles.includes('admin'),
              ).length,
            ).toBeGreaterThanOrEqual(1)
          }
        },
      ),
      { numRuns: 100 },
    )
  })

  it('계정 삭제 뒤 관리자가 없으면, 가입 시각이 가장 이른 활성 구성원을 선택한다', () => {
    const withoutAdmin: readonly Membership[] = [
      { ...members[1]!, userId: 'late', joinedAt: new Date('2026-09-03T00:00:00.000Z') },
      { ...members[1]!, userId: 'early', joinedAt },
      { ...members[1]!, userId: 'removed', status: 'removed', joinedAt: new Date(0) },
    ]
    const promoted = promoteEarliestActiveMember(withoutAdmin)
    expect(promoted.find((member) => member.userId === 'early')?.roles).toEqual(['admin'])
    expect(promoted.find((member) => member.userId === 'late')?.roles).toEqual(['editor'])
    expect(
      promoteEarliestActiveMember(withoutAdmin.map((member) => ({ ...member, status: 'removed' }))),
    ).toEqual(withoutAdmin.map((member) => ({ ...member, status: 'removed' })))
  })

  it('다른 조직의 관리자는 현재 조직의 마지막 관리자 판단에 영향을 주지 않는다', () => {
    const withOtherOrg = [
      ...members,
      { ...members[0]!, organizationId: 'org-2', userId: 'other-admin' },
    ]
    expect(() => removeMembership(withOtherOrg, 'admin-1')).toThrowError(
      expect.objectContaining({ code: 'LAST_ADMIN_REQUIRED' }),
    )
  })
})
