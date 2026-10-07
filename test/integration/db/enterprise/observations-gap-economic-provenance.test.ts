import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EvaluateEconomicValue } from '@/application/enterprise/use-cases/evaluate-economic-value'
import { parseEconomicEvaluationResult1 } from '@/infrastructure/persistence/economic-evaluation-schema'
import { createObservationGapEconomicFixture } from '../../../support/observations-gap-economic-fixture'

describe('observations-gap: Economic1 typed 메타데이터 전파와 전체 금액 미입수', () => {
  let f: Awaited<ReturnType<typeof createObservationGapEconomicFixture>>
  beforeAll(async () => {
    f = await createObservationGapEconomicFixture()
  }, 180000)
  afterAll(async () => {
    await f?.database.close()
  })

  it.each([
    ['비용만 합성', true, false, false, true],
    ['측정만 합성', false, true, false, true],
    ['가치만 합성', false, false, true, true],
    ['각 입력은 고객 계약 enum', false, false, false, false],
  ] as const)(
    '%s의 전달 flag를 정확히 고정하고 draft를 재무 확정으로 바꾸지 않는다',
    async (_label, costSynthetic, datasetSynthetic, valueSynthetic, expectedSynthetic) => {
      // 물리적 자료는 모두 mock이다. false는 고객 계약 payload의 논리 분기를 시험하기 위한 typed flag다.
      const ledger = await f.ledger(costSynthetic),
        dataset = await f.dataset(datasetSynthetic),
        claim = await f.claim(valueSynthetic)
      const fixed = await new EvaluateEconomicValue(f.dependencies).execute(f.context, {
        scope: f.scope,
        serviceId: f.service.service.id,
        costLedgerRevisionId: ledger.id,
        outcomeDatasetRevisionId: dataset.revision.id,
        valueRevisionIds: [claim.revision.id],
        investmentAssumption: '10000000',
      })
      expect(fixed.document).toMatchObject({
        syntheticDependency: expectedSynthetic,
        cost: { status: 'calculated', amount: '54500000', knownPartial: null },
        outcome: { status: 'calculated', value: '1' },
        value: { status: 'calculated', netBenefit: '5500000', basis: 'assumed' },
        roi: { status: 'calculated', ratio: '0.55', basis: 'investment_assumption' },
      })
      expect(parseEconomicEvaluationResult1(fixed.document)).toEqual(fixed.document)
      const read = await f.observations.read(f.context, {
        scope: f.scope,
        recordKind: 'economic_evaluation',
        revisionId: fixed.id,
      })
      expect(read).toMatchObject({
        revision: fixed,
        sourceMode: expectedSynthetic ? 'synthetic' : 'customer_input',
      })
      expect(
        (
          await f.observations.read(f.context, {
            scope: f.scope,
            recordKind: 'value_claim',
            revisionId: claim.revision.id,
          })
        ).revision,
      ).toMatchObject({ state: 'draft' })
    },
  )
  it('모든 원가 금액이 없으면 knownPartial=null을 보존하고 ROI를 산출하지 않는다', async () => {
    const ledger = await f.ledger(false, true),
      dataset = await f.dataset(false)
    const fixed = await new EvaluateEconomicValue(f.dependencies).execute(f.context, {
      scope: f.scope,
      serviceId: f.service.service.id,
      costLedgerRevisionId: ledger.id,
      outcomeDatasetRevisionId: dataset.revision.id,
      valueRevisionIds: [],
      investmentAssumption: '10000000',
    })
    expect(fixed.document).toMatchObject({
      cost: { status: 'unknown', amount: null, knownPartial: null },
      outcome: { status: 'calculated', value: '1' },
      value: { status: 'unknown', netBenefit: null, reasonCode: 'COST_INCOMPLETE' },
      roi: { status: 'unknown', ratio: null, reasonCode: 'VALUE_UNKNOWN' },
    })
    expect(fixed.document.cost.missingFields.length).toBeGreaterThan(0)
    expect(fixed.document.restrictionCodes).toContain('COST_INCOMPLETE')
    expect(parseEconomicEvaluationResult1(fixed.document)).toEqual(fixed.document)
    expect(
      (
        await f.observations.read(f.context, {
          scope: f.scope,
          recordKind: 'economic_evaluation',
          revisionId: fixed.id,
        })
      ).revision,
    ).toEqual(fixed)
  })
})
