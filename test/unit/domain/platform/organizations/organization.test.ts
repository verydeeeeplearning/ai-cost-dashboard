import { describe, expect, it } from 'vitest'
import { createOrganizationInvitation } from '@/domain/platform/organizations/invitation'
import {
  createPersonalOrganization,
  renameOrganization,
} from '@/domain/platform/organizations/organization'

const createdAt = new Date('2026-09-01T00:00:00.000Z')

describe('조직 규칙', () => {
  it('첫 로그인에서 개인 조직을 만들고, 관리자 역할을 부여한다', () => {
    const created = createPersonalOrganization('org-1', 'user-1', createdAt)
    expect(created.organization).toEqual({
      id: 'org-1',
      name: '내 조직',
      kind: 'personal',
      createdBy: 'user-1',
      createdAt,
    })
    expect(created.membership).toMatchObject({
      organizationId: 'org-1',
      userId: 'user-1',
      roles: ['admin'],
      status: 'active',
    })
  })

  it('이름의 앞뒤 공백을 제거하고, 1~80자만 허용한다', () => {
    const subject = createPersonalOrganization('org-1', 'user-1', createdAt).organization
    expect(renameOrganization(subject, ' 새 이름 ').name).toBe('새 이름')
    expect(renameOrganization(subject, '가'.repeat(80)).name).toHaveLength(80)
    for (const name of ['   ', '가'.repeat(81)]) {
      expect(() => renameOrganization(subject, name)).toThrowError(
        expect.objectContaining({ code: 'VALIDATION_FAILED' }),
      )
    }
    expect(subject.name).toBe('내 조직')
  })

  it('개인 조직에서 다른 사용자를 초대하면, 팀 조직으로 바뀐다', () => {
    const subject = createPersonalOrganization('org-1', 'user-1', createdAt).organization
    const first = createOrganizationInvitation(subject, {
      id: 'invite-1',
      email: 'other@example.com',
      roles: ['viewer'],
      createdAt,
    })
    expect(first.organization.kind).toBe('team')
    expect(first.invitation.organizationId).toBe('org-1')
    const second = createOrganizationInvitation(first.organization, {
      id: 'invite-2',
      email: 'another@example.com',
      roles: ['editor'],
      createdAt,
    })
    expect(second.organization.kind).toBe('team')
    expect(subject.kind).toBe('personal')
  })
})
