import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { evaluateDecisionProviderCost } from '@/application/enterprise/use-cases/evaluate-decision-provider-cost'
import type { DecisionProviderCostInput } from '@/domain/enterprise/decision-provider-unit-cost'
import { priceRevisionInput } from '../../../support/price-revision'
import { canonicalJson } from '@/application/mappers/canonical-json'

const hasher = {
  sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
}
function input(): DecisionProviderCostInput {
  return {
    period: {
      start: '2026-10-01T00:00:00+09:00',
      end: '2026-11-01T00:00:00+09:00',
      timeZone: 'Asia/Seoul',
    },
    currency: 'USD',
    temporalPolicy: 'effective_period',
    scope: { supportPlan: null, includedResourceIds: null, power: 'included', taxes: 'unknown' },
    usage: {
      kind: 'gpu',
      units: '2',
      gpusPerUnit: 8,
      billingPeriod: 'hour',
      months: '1',
      hoursPerMonth: '744',
      pricingCondition: 'on_demand',
    },
    selection: {
      query: {
        scope: { kind: 'public' },
        modelId: null,
        optionId: 'gpu-a',
        provider: '시험 공급자',
        channel: 'gpu_rental',
        region: 'seoul',
        valuationDate: '2026-10-01',
      },
      revisions: [
        priceRevisionInput({
          id: 'gpu-8',
          modelId: null,
          optionId: 'gpu-a',
          provider: '시험 공급자',
          channel: 'gpu_rental',
          region: 'seoul',
          dimension: 'gpu_hour',
          unitQuantity: '1',
          rate: '24',
          conditions: { billingPeriod: 'hour', gpusPerUnit: 8 },
        }),
      ],
    },
  }
}
describe('공급 사용료의 고정 계산 문서', () => {
  it('원문 개정·조건·산식과 부분합을 직렬화하고 같은 입력의 hash를 재현합니다', async () => {
    const result = await evaluateDecisionProviderCost(input(), hasher)
    expect(result.result.subtotal).toEqual({
      status: 'calculated',
      value: { amount: '35712', currency: 'USD' },
    })
    expect(JSON.parse(JSON.stringify(result))).toEqual(result)
    expect(result).toEqual(await evaluateDecisionProviderCost(input(), hasher))
    expect(result.inputManifestHash).toBe(
      await hasher.sha256Hex(canonicalJson(result.inputManifest)),
    )
    expect(result.resultHash).toBe(await hasher.sha256Hex(canonicalJson(result.result)))
    expect(result.inputManifest.selection.revisions[0]).toMatchObject({
      id: 'gpu-8',
      rate: '24',
      unitQuantity: '1',
      evidenceIds: ['evidence-one'],
    })
  })
  it('새 가격·지원 범위·usage는 새 문서가 되며 과거 문서를 바꾸지 않습니다', async () => {
    const source = input(),
      old = await evaluateDecisionProviderCost(source, hasher),
      saved = JSON.stringify(old)
    const changed = await evaluateDecisionProviderCost(
      {
        ...source,
        selection: {
          ...source.selection,
          revisions: [
            { ...source.selection.revisions[0]!, rate: '25', contentHash: 'b'.repeat(64) },
          ],
        },
      },
      hasher,
    )
    expect(changed.fingerprint).not.toBe(old.fingerprint)
    expect(changed.result.subtotal).toMatchObject({
      status: 'calculated',
      value: { amount: '37200' },
    })
    const scope = await evaluateDecisionProviderCost(
      { ...source, scope: { ...source.scope, supportPlan: 'premium' } },
      hasher,
    )
    expect(scope.inputManifestHash).not.toBe(old.inputManifestHash)
    expect(JSON.stringify(old)).toBe(saved)
  })
  it('조회 불가·적용 확인의 책임을 계산 허가나 전체 평가 완료로 주장하지 않습니다', async () => {
    const result = await evaluateDecisionProviderCost(input(), hasher)
    expect(result.accessValidation).toBe('required_at_caller')
    expect(result.result.claims).toEqual({
      fullTca: false,
      cashSavings: false,
      customerQuality: false,
      contractConfirmed: false,
    })
    expect(result.result.warnings).toContain('PROVIDER_USAGE_SUBTOTAL_ONLY')
  })
})
