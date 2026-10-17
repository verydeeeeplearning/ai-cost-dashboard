import { describe, expect, it } from 'vitest'
import { calculateDecisionRoleLabor } from '@/domain/enterprise/decision-role-labor'
import type { DecisionRoleLaborInput } from '@/domain/enterprise/decision-role-labor'
import { laborInput, costPeriod } from '../../../support/labor-and-fx'
import { operatingRecordFixture } from '../../../support/enterprise-operations-fixtures'

function fixture(): DecisionRoleLaborInput {
  const source = laborInput(),
    record = operatingRecordFixture()
  const basis = (roleId: string, salary: string) => ({
    selection: {
      alternativeRevisionId: '00000000-0000-4000-8000-000000000099',
      roleId,
      reference: { revisionId: 'fixed-wage', itemId: 'wage', normalizedHash: 'b'.repeat(64) },
      population: source.population,
      timeBasis: 'worked' as const,
      reason: '고정 공수 단계에 해당 역할의 임금 참고값을 명시적으로 적용합니다.',
    },
    reference: {
      ...source.reference!,
      timeBasis: 'worked' as const,
      values: { low: null, base: salary, high: null },
      monthlyHours: {
        ...source.reference!.monthlyHours!,
        value: '100',
        timeBasis: 'worked' as const,
      },
    },
    pinHash: 'a'.repeat(64),
  })
  return {
    period: costPeriod,
    syntheticDependency: true,
    declaredRoles: ['reviewer', 'operator'],
    assisted: {
      ...record.assisted,
      demand: { ...record.assisted.demand, period: costPeriod, value: '10' },
      reviewMinutesPerItem: '3',
      acceptedAdjustmentMinutesPerItem: '1',
      fallbackMinutesPerItem: '4',
      acceptedFraction: '0.5',
      operationsMinutes: '10',
    },
    roles: [
      { basis: basis('reviewer', '6000'), phases: ['review'] },
      {
        basis: basis('operator', '12000'),
        phases: ['accepted_adjustment', 'fallback', 'operations'],
      },
    ],
  }
}
describe('명시 역할별 공개 임금과 서버 고정 공수 구성', () => {
  it('역할별 30분과35분을 다른 임금으로 계산하며 총부담 미확인을 유지합니다', () => {
    const result = calculateDecisionRoleLabor(fixture())
    expect(result.rows.map((row) => ({ roleId: row.roleId, minutes: row.minutes }))).toEqual([
      { roleId: 'reviewer', minutes: '30' },
      { roleId: 'operator', minutes: '35' },
    ])
    expect(result.total).toMatchObject({
      status: 'unknown',
      reasonCode: 'EMPLOYER_BURDEN_UNCONFIRMED',
    })
    expect(
      result.total.status === 'unknown' ? result.total.knownPartial?.amount.toString() : null,
    ).toBe('100')
    expect(result.totalMinutes).toBe('65')
  })
  it('한 단계의 중복 역할 귀속과 선언되지 않은 역할을 거부합니다', () => {
    const f = fixture()
    expect(() =>
      calculateDecisionRoleLabor({
        ...f,
        roles: [
          f.roles[0]!,
          { ...f.roles[1]!, phases: ['review', 'accepted_adjustment', 'fallback', 'operations'] },
        ],
      }),
    ).toThrow()
    expect(() => calculateDecisionRoleLabor({ ...f, declaredRoles: ['reviewer'] })).toThrow()
  })
  it('미분류 단계는0으로 채우거나 다른 역할 임금을 적용하지 않습니다', () => {
    const f = fixture(),
      result = calculateDecisionRoleLabor({ ...f, roles: [f.roles[0]!] })
    expect(result.total).toMatchObject({
      status: 'unknown',
      reasonCode: 'LABOR_ROLE_PHASE_UNCONFIRMED',
    })
    expect(result.unassignedPhases).toEqual(['accepted_adjustment', 'fallback', 'operations'])
    expect(
      result.total.status === 'unknown' ? result.total.knownPartial?.amount.toString() : null,
    ).toBe('30')
  })
})
