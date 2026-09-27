import { describe, expect, it } from 'vitest'
import { normalizeMembershipRoles } from '@/domain/platform/organizations/membership'

describe('구성원 역할 정규화', () => {
  it('조회자와 다른 역할을 함께 지정하면, 조회자를 제외한다', () => {
    expect(normalizeMembershipRoles(['viewer', 'editor'])).toEqual(['editor'])
    expect(normalizeMembershipRoles(['viewer', 'budget_approver'])).toEqual(['budget_approver'])
  })

  it('관리자와 다른 역할을 함께 지정하면, 관리자만 남긴다', () => {
    expect(normalizeMembershipRoles(['viewer', 'admin', 'editor'])).toEqual(['admin'])
  })

  it('역할을 표의 순서로 정렬하고, 중복을 제거한다', () => {
    expect(normalizeMembershipRoles(['budget_approver', 'editor', 'budget_approver'])).toEqual([
      'editor',
      'budget_approver',
    ])
  })

  it('빈 역할 목록과 정의되지 않은 역할을 거부한다', () => {
    expect(() => normalizeMembershipRoles([])).toThrowError(
      expect.objectContaining({ code: 'VALIDATION_FAILED' }),
    )
    expect(() => normalizeMembershipRoles(['owner' as never])).toThrowError(
      expect.objectContaining({ code: 'VALIDATION_FAILED' }),
    )
  })
})
