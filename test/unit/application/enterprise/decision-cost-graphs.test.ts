import { describe, expect, it } from 'vitest'
import {
  createDecisionCostGraphs,
  type DecisionCostGraphInput,
} from '@/application/enterprise/decision-cost-graphs'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { ORG_ID } from '../../../support/platform-db'
import { DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH } from '@/application/enterprise/decision-analysis-engine-artifact'

const hasher = new NodeSha256Hasher()
const pin = { kind: 'tca_evaluation' as const, id: 'run-1', payloadHash: 'a'.repeat(64) }
function input(): DecisionCostGraphInput {
  const basis = {
    organizationId: ORG_ID,
    dataMode: 'demo' as const,
    serviceId: ORG_ID,
    period: { start: '2026-09-01T00:00:00Z', end: '2026-10-01T00:00:00Z', timeZone: 'UTC' },
    currency: 'KRW',
    recognitionBasis: 'period_cost' as const,
    scopeKey: 'direct_api',
  }
  return {
    before: basis,
    after: basis,
    periodPolicy: 'same_period',
    openingPins: [pin],
    closingPins: [pin],
    reconciliationPolicy: null,
    syntheticDependency: true,
    trend: [],
    waterfall: {
      currency: 'KRW',
      opening: { amount: '9', complete: true },
      closing: { amount: '11', complete: true },
      groups: [],
    },
  }
}
describe('고정 G01·G02 문서 소비 계약', () => {
  it('고정 정책·총액 원천·엔진을 manifest와 hash로 재현한다', async () => {
    const value = input(),
      first = await createDecisionCostGraphs(value, hasher)
    expect(await createDecisionCostGraphs(value, hasher)).toEqual(first)
    expect(first.result.waterfall.residual).toBe('2')
    expect(first.inputManifest.pins).toEqual([pin])
    expect(first.engineArtifactHash).toBe(DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH)
    expect(first.inputManifest.engineArtifactHash).toBe(DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH)
    expect(first.accessValidation).toBe('required_at_hydration_and_return')
    expect(first.persisted).toBe(false)
  })
  it('기간·통화·비용범위 불일치는 null 잔차와 비교 제한을 반환한다', async () => {
    for (const change of [
      { currency: 'USD' },
      { scopeKey: 'full_tca' },
      { period: { ...input().after.period, start: '2026-09-02T00:00:00Z' } },
    ]) {
      const value = input(),
        result = await createDecisionCostGraphs(
          { ...value, after: { ...value.after, ...change } },
          hasher,
        )
      expect(result.result.comparisonRestriction).toBe('COMPARISON_SCOPE_MISMATCH')
      expect(result.result.waterfall.residual).toBeNull()
      expect(result.result.waterfall.steps).toEqual([])
    }
  })
  it('서로 다른 월은 명시된 순차기간 정책으로만 비교한다', async () => {
    const value = input(),
      before = {
        ...value.before,
        period: {
          ...value.before.period,
          start: '2026-08-01T00:00:00Z',
          end: '2026-09-01T00:00:00Z',
        },
      }
    expect(
      (
        await createDecisionCostGraphs(
          { ...value, before, periodPolicy: 'sequential_periods' },
          hasher,
        )
      ).result.comparisonRestriction,
    ).toBeNull()
  })
  it('동일 원천의 다른 hash와 근거 없는 총액과 미고정 대사 정책을 거부한다', async () => {
    const value = input()
    await expect(
      createDecisionCostGraphs(
        { ...value, closingPins: [{ ...pin, payloadHash: 'c'.repeat(64) }] },
        hasher,
      ),
    ).rejects.toThrow()
    await expect(createDecisionCostGraphs({ ...value, closingPins: [] }, hasher)).rejects.toThrow()
    await expect(
      createDecisionCostGraphs(
        { ...value, closingPins: [{ ...pin, kind: 'reconciliation' }] },
        hasher,
      ),
    ).rejects.toThrow()
  })
})
