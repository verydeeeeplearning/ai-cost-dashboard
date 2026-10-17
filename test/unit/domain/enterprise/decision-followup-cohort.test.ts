import { describe, expect, it } from 'vitest'
import { evaluateDecisionFollowupComparison } from '@/domain/enterprise/decision-followup-comparison'
import { decisionFollowupFixture } from '../../../support/decision-followup-fixture'
describe('실제 적용 범위에 고정한 후속 비교', () => {
  it('집계 자료의 실제 모집단 수와 선언한 분모가 다르면 품질 비율을 확정하지 않습니다', () => {
    const f = decisionFollowupFixture(),
      base = f.actualOutcome.dataset
    const quality = (joint: string) => ({
      ...base,
      measurementKind: 'quality' as const,
      cohort: { ...base.cohort, expectedPopulationCount: '3' },
      records: [
        {
          kind: 'quality' as const,
          evaluationStage: 'joint_quality_slo' as const,
          sourceRecordKey: 'aggregate',
          serviceId: base.serviceId,
          definitionRevisionId: base.definitionRevisionId,
          populationId: base.populationId,
          period: base.period,
          occurredAt: base.period.start,
          populationCount: '2',
          eligibleCount: '2',
          missingCount: '0',
          qualityPassedCount: joint,
          sloPassedCount: joint,
          jointPassedCount: joint,
          jointBasis: 'direct_joint' as const,
          sampleMethod: 'full_population' as const,
        },
      ],
    })
    expect(
      evaluateDecisionFollowupComparison({
        ...f,
        adjustedOutcome: { ...f.adjustedOutcome, dataset: quality('2') },
        actualOutcome: { ...f.actualOutcome, dataset: quality('1') },
      }).quality,
    ).toMatchObject({ status: 'unknown', reasonCode: 'QUALITY_DENOMINATOR_MISMATCH' })
  })
  it('지연·부분 적용을 명시하고 별도 조정 기준을 사용하면서 원래 계획을 보존합니다', () => {
    const input = decisionFollowupFixture(),
      before = JSON.stringify(input),
      result = evaluateDecisionFollowupComparison(input)
    expect(result.originalPlan.cost?.amount).toBe('1000')
    expect(result.execution.appliedRatio).toBe('0.6')
    expect(result.restrictionCodes).toContain('EXECUTION_DELAYED')
    expect(result.cost).toMatchObject({
      status: 'calculated',
      planned: '900',
      actual: '810',
      delta: '-90',
    })
    expect(result.outcome).toMatchObject({
      status: 'calculated',
      planned: '2',
      actual: '1',
      delta: '-1',
    })
    expect(result.labor).toMatchObject({ status: 'calculated', saved: '30', cashSaving: null })
    expect(result.quality).toMatchObject({
      status: 'calculated',
      actual: '0.5',
      denominator: '2',
      denominatorBasis: 'expected_population',
    })
    expect(result.claimEligibility).toEqual({
      causalEffect: false,
      realizedSavings: false,
      financeConfirmed: false,
    })
    expect(JSON.stringify(input)).toBe(before)
  })
  it('partial 설명문에서 100%를 추정하거나 누락된 청구를 0원으로 사용하지 않습니다', () => {
    const input = decisionFollowupFixture()
    expect(
      evaluateDecisionFollowupComparison({
        ...input,
        execution: { ...input.execution, coverage: null },
      }).cost,
    ).toMatchObject({ status: 'unknown', reasonCode: 'APPLICATION_COVERAGE_UNFIXED' })
    const missing = evaluateDecisionFollowupComparison({ ...input, actualCosts: [] })
    expect(missing.cost).toMatchObject({ status: 'unknown', reasonCode: 'INCOMPLETE_SCOPE' })
    expect(missing.labor.status).toBe('calculated')
    expect(missing.quality.status).toBe('calculated')
  })
  it('다른 cohort·기간과 미완료 관측은 해당 비교를 제한합니다', () => {
    const input = decisionFollowupFixture(),
      different = {
        ...input.actualOutcome.dataset,
        cohort: { ...input.actualOutcome.dataset.cohort, cohortId: 'another-cohort' },
      }
    expect(
      evaluateDecisionFollowupComparison({
        ...input,
        actualOutcome: { ...input.actualOutcome, dataset: different },
      }).outcome,
    ).toMatchObject({ status: 'unknown', reasonCode: 'COHORT_SCOPE_MISMATCH' })
    const open = {
      ...input.actualOutcome.dataset,
      cohort: { ...input.actualOutcome.dataset.cohort, closed: false },
    }
    expect(
      evaluateDecisionFollowupComparison({
        ...input,
        actualOutcome: { ...input.actualOutcome, dataset: open },
      }).outcome,
    ).toMatchObject({ status: 'unknown', reasonCode: 'COHORT_INCOMPLETE' })
    const period = { ...input.basis.period, start: '2026-10-01T00:00:00.000Z' }
    expect(
      evaluateDecisionFollowupComparison({ ...input, basis: { ...input.basis, period } }).cost,
    ).toMatchObject({ status: 'unknown', reasonCode: 'COMPARISON_PRECEDES_APPLICATION' })
  })
  it('롤백 이후를 포함한 구간과 중복 청구·노무 사건을 비용 절감으로 확정하지 않습니다', () => {
    const input = decisionFollowupFixture()
    expect(
      evaluateDecisionFollowupComparison({
        ...input,
        execution: { ...input.execution, rollbackAt: '2026-10-20T00:00:00.000Z' },
      }).cost,
    ).toMatchObject({ status: 'unknown', reasonCode: 'COMPARISON_CROSSES_ROLLBACK' })
    expect(
      evaluateDecisionFollowupComparison({
        ...input,
        actualCosts: [...input.actualCosts, input.actualCosts[0]!],
      }).cost,
    ).toMatchObject({ status: 'unknown', reasonCode: 'DUPLICATE_EVENT_REPRESENTATION' })
    const labor = {
      ...input.actualLabor.dataset,
      records: [
        ...input.actualLabor.dataset.records,
        { ...input.actualLabor.dataset.records[0]!, sourceRecordKey: 'duplicate-labor' },
      ],
    }
    expect(
      evaluateDecisionFollowupComparison({
        ...input,
        actualLabor: { ...input.actualLabor, dataset: labor },
      }).labor,
    ).toMatchObject({ status: 'unknown', reasonCode: 'DUPLICATE_LABOR_EVENT' })
  })
})
