import { describe, it, expect } from 'vitest'
import { syntheticCompanyDeclaredRolePolicy } from '@/infrastructure/enterprise/synthetic-company-declared-role-policy'
describe('합성 회사의 명시 역할 정책', () => {
  it('두 역할의 명시 정책을 제공하고 단계명과 원천 숫자는 사용하지 않습니다', () => {
    expect(syntheticCompanyDeclaredRolePolicy(['operator', 'reviewer'])).toEqual([
      { phase: 'review', roleId: 'reviewer' },
      { phase: 'accepted_adjustment', roleId: 'operator' },
      { phase: 'fallback', roleId: 'operator' },
      { phase: 'operations', roleId: 'operator' },
    ])
  })
  it('기존 단일역할도 명시 정책으로 제공하되 이름이 비슷한 미등록역할을 추론하지 않습니다', () => {
    expect(syntheticCompanyDeclaredRolePolicy(['support-operator'])?.map((v) => v.roleId)).toEqual(
      Array(4).fill('support-operator'),
    )
    expect(syntheticCompanyDeclaredRolePolicy(['operator'])?.map((v) => v.roleId)).toEqual(
      Array(4).fill('operator'),
    )
    expect(syntheticCompanyDeclaredRolePolicy(['reviewer-name', 'operator-name'])).toBeNull()
    expect(syntheticCompanyDeclaredRolePolicy(['operator', 'reviewer', 'unknown'])).toBeNull()
    expect(syntheticCompanyDeclaredRolePolicy([])).toBeNull()
  })
})
