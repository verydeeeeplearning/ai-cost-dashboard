import { describe, expect, it } from 'vitest'
import { PublishedPublicEconomicRegistry } from '@/infrastructure/enterprise/published-public-economic-registry'
import { kepcoElectricitySnapshot } from '@/infrastructure/enterprise/kepco-public-electricity-leaf'
import { ReadPublicEconomicInputs } from '@/application/enterprise/use-cases/read-public-economic-inputs'
import { calculateLaborCostReference } from '@/domain/enterprise/labor-cost-reference'
import { evidenceRights, fixedEvidenceRevision } from '../../../support/enterprise-evidence'

const at = '2026-10-11T00:00:00.000Z'
const usage = {
  kind: 'labor_statistics' as const,
  purpose: 'labor_estimate' as const,
  period: { start: at, end: '2026-11-11T00:00:00.000Z', timeZone: 'Asia/Seoul' },
  expectedUnit: 'KRW/worker/month',
  expectedCurrency: 'KRW',
  conditions: { region: '전국', timeBasis: 'worked' },
  temporalPolicy: 'snapshot_reference' as const,
  use: 'internal_report' as const,
}

describe('공통 공개 자료 경로의 고용노동부 임금 입력', () => {
  it('국내 요금 자료를 수록해도 미확인 적용 조건을 승인된 계산 입력으로 바꾸지 않는다', async () => {
    const registry = new PublishedPublicEconomicRegistry({ findSourceRevision: async () => null })
    const result = await new ReadPublicEconomicInputs({
      reader: registry,
      access: { readCurrent: async () => ({ state: 'unconfirmed', rights: null }) },
      clock: { now: () => at },
    }).execute({
      ...usage,
      kind: 'korean_electricity',
      purpose: 'cost_estimate',
      expectedUnit: 'KRW/kWh',
      conditions: { country: 'KR' },
    })
    expect(result.items.map((item) => item.metadata.revisionId).sort()).toEqual([
      'kepco-general-a2-2026-05-26',
      'kepco-tariff-2024-07-01',
    ])
    for (const item of result.items) {
      expect(item).toMatchObject({
        input: null,
        inputStatus: 'restricted',
        assessment: { canEstimate: false },
      })
      expect(item.assessment.reasons).toContain('EFFECTIVE_PERIOD_UNCONFIRMED')
    }
    expect(kepcoElectricitySnapshot().rights).toMatchObject({
      purposeScope: 'enterprise_commercial_reuse',
      decisionBasis: 'product_policy_blocks_enterprise_reuse_without_separate_permission',
      permissions: {
        read: 'unconfirmed',
        store: 'denied',
        process: 'denied',
        internal_report: 'denied',
        external_report: 'denied',
        redistribute: 'denied',
      },
    })
  })
  it('자료가 등록되어도 출처와 현재 권리 확인 전에는 계산값을 반환하지 않는다', async () => {
    const registry = new PublishedPublicEconomicRegistry({ findSourceRevision: async () => null })
    const result = await new ReadPublicEconomicInputs({
      reader: registry,
      access: { readCurrent: async () => ({ state: 'unconfirmed', rights: null }) },
      clock: { now: () => at },
    }).execute(usage)
    expect(result.items).toHaveLength(1)
    expect(result.items[0]).toMatchObject({
      metadata: { sourceRevisionId: null, syntheticDependency: false },
      input: null,
      assessment: { canEstimate: false },
    })
  })

  it('같은 모집단의 월임금과 실제 근로시간을 계산에 연결하고 부담 미확인을 보존한다', async () => {
    const registry = new PublishedPublicEconomicRegistry({
      findSourceRevision: async () => evidenceRights.sourceRevisionId,
    })
    const rights = fixedEvidenceRevision({
      ...evidenceRights,
      sourceKind: 'public_statistics' as const,
    })
    let withdrawn = false
    const reader = new ReadPublicEconomicInputs({
      reader: registry,
      access: {
        readCurrent: async () => ({ state: withdrawn ? 'withdrawn' : 'available', rights }),
      },
      clock: { now: () => at },
    })
    const result = await reader.execute(usage)
    expect(result.items).toHaveLength(1)
    const item = result.items[0]!
    expect(item.assessment.canEstimate).toBe(true)
    if (item.input?.kind !== 'labor_statistics') throw new Error('임금 계산 입력이 없습니다.')
    const reference = item.input.reference
    const input = {
      roleId: 'synthetic-all-occupations',
      period: usage.period,
      minutes: '9228',
      timeBasis: 'worked' as const,
      population: reference.population,
      syntheticDependency: true,
      reference,
      selectionPolicy: {
        id: 'explicit-national-average/1',
        contentHash: 'a'.repeat(64),
        sourceRef: 'synthetic-scenario:general-role',
        reason: '합성 시연의 전체 직무 대표역할에 2025년 전국 평균을 명시적으로 적용합니다.',
      },
      burdenPolicy: null,
      timeConversion: null,
    }
    const computed = calculateLaborCostReference(input)
    expect(computed.cost.base.status).toBe('unknown')
    if (computed.cost.base.status !== 'unknown') throw new Error('총부담은 미확인입니다.')
    expect(computed.cost.base.knownPartial?.amount.toString()).toBe('4205000')
    expect(computed.claims).toEqual({ actualSalary: false, cashSavings: false, realizedRoi: false })
    expect(reference.syntheticDependency).toBe(false)
    expect(computed.syntheticDependency).toBe(true)
    expect(
      calculateLaborCostReference({
        ...input,
        population: { ...reference.population, occupation: '소프트웨어 개발자' },
      }).scopeDifferences,
    ).toEqual(['occupation'])
    withdrawn = true
    expect((await reader.execute(usage)).items[0]!.input).toBeNull()
  })
})
