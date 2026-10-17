import { expect, it } from 'vitest'
import {
  pairDecisionModelApiDrivers,
  type DecisionModelApiDriverBasis,
} from '@/application/enterprise/decision-model-api-drivers'
import { decomposeDecisionCostDrivers } from '@/domain/enterprise/decision-cost-drivers'
const pin = { kind: 'input_snapshot' as const, id: 'fixed-model', payloadHash: 'a'.repeat(64) }
function basis(
  key: string,
  requests: string,
  retryRequests: string,
  price: string,
): DecisionModelApiDriverBasis {
  return {
    scopeKey: 'fixed-same-service-period-definition-demand-domain',
    interpretation: 'conditional_model_api_cost',
    model: { modelId: key, provider: 'synthetic-unit', channel: 'unit-test', region: null },
    key,
    requests,
    retryRequests,
    inputTokensPerRequest: '1000000',
    outputTokensPerRequest: '0',
    inputPerMillion: price,
    outputPerMillion: '0',
    currency: 'USD',
    publicSnapshotKey: 'fixed-public-catalog',
    publicObservedAt: '2026-10-01T00:00:00Z',
    fixedAt: '2026-10-07T00:00:00Z',
    pins: [pin],
    cacheBasis: 'not_in_fixed_model',
    unit: 'request',
    populationId: 'synthetic-api-population',
  }
}
it('고정 기준과 대안의 처리량·모델·재시도 근거를 소비하고 cache 기여를 0으로 만들지 않는다', () => {
  const groups = pairDecisionModelApiDrivers(
    basis('old', '100', '0', '9'),
    basis('new', '120', '30', '10'),
  )
  expect(groups).toHaveLength(1)
  const result = decomposeDecisionCostDrivers({
    currency: 'USD',
    opening: { amount: '900', complete: true },
    closing: { amount: '1500', complete: true },
    groups,
  })
  expect(result.steps.map((step) => step.amount)).toEqual(['180', '120', '300', null])
  expect(result.steps[3]!.reasonCodes).toContain('SOURCE_UNAVAILABLE')
  expect(result.residual).toBe('0')
  expect(result.reconstructedClosing).toBe('1500')
  expect(result.causalAttribution).toBe(false)
})
it('새 가격·통화와 새 관측만으로 차이를 모델 요인에 임의 귀속하지 않는다', () => {
  const before = basis('same', '100', '0', '9'),
    after = basis('same', '100', '0', '20')
  const groups = pairDecisionModelApiDrivers(before, after)
  const result = decomposeDecisionCostDrivers({
    currency: 'USD',
    opening: { amount: '900', complete: true },
    closing: { amount: '2000', complete: true },
    groups,
  })
  expect(result.knownContribution).toBe('0')
  expect(result.residual).toBe('1100')
  expect(pairDecisionModelApiDrivers(before, { ...after, currency: 'KRW' })).toEqual([])
  expect(
    pairDecisionModelApiDrivers(before, {
      ...after,
      key: 'new',
      publicObservedAt: '2026-10-08T00:00:00Z',
    }),
  ).toEqual([])
  expect(pairDecisionModelApiDrivers(before, { ...after, unit: 'gpu_hour' })).toEqual([])
  expect(pairDecisionModelApiDrivers(before, { ...after, populationId: 'other' })).toEqual([])
  expect(pairDecisionModelApiDrivers(before, { ...after, publicObservedAt: 'unknown' })).toEqual([])
  expect(() =>
    pairDecisionModelApiDrivers(before, {
      ...after,
      pins: [{ ...pin, payloadHash: 'b'.repeat(64) }],
    }),
  ).toThrow()
})
it('음수 처리량 변화도 같은 고정 단가로 분해하고 잔차를 정확히 보존한다', () => {
  const groups = pairDecisionModelApiDrivers(
    basis('same', '100', '0', '9'),
    basis('same', '80', '0', '9'),
  )
  const result = decomposeDecisionCostDrivers({
    currency: 'USD',
    opening: { amount: '900', complete: true },
    closing: { amount: '720', complete: true },
    groups,
  })
  expect(result.steps[0]!.amount).toBe('-180')
  expect(result.residual).toBe('0')
  expect(result.reconstructedClosing).toBe('720')
})
