import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { evaluateDecisionElectricityCost } from '@/application/enterprise/use-cases/evaluate-decision-electricity-cost'
import { evaluateDecisionProviderCost } from '@/application/enterprise/use-cases/evaluate-decision-provider-cost'
import { electricityInput } from '../../../support/korean-electricity'
import { priceRevisionInput } from '../../../support/price-revision'
const hasher = {
  sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
}
async function supplier() {
  return evaluateDecisionProviderCost(
    {
      period: electricityInput().period,
      currency: 'USD',
      temporalPolicy: 'effective_period',
      scope: {
        supportPlan: 'standard',
        includedResourceIds: ['compute', 'power'],
        power: 'included',
        taxes: 'unknown',
      },
      usage: {
        kind: 'gpu',
        units: '1',
        gpusPerUnit: 8,
        billingPeriod: 'hour',
        months: '1',
        hoursPerMonth: '24',
        pricingCondition: 'on_demand',
      },
      selection: {
        query: {
          scope: { kind: 'public' },
          modelId: null,
          optionId: 'gpu',
          provider: 'fixture',
          channel: 'gpu_rental',
          region: 'seoul',
          valuationDate: '2026-10-01',
        },
        revisions: [
          priceRevisionInput({
            id: 'gpu',
            modelId: null,
            optionId: 'gpu',
            provider: 'fixture',
            channel: 'gpu_rental',
            region: 'seoul',
            dimension: 'gpu_hour',
            rate: '1',
            conditions: { gpusPerUnit: 8, billingPeriod: 'hour' },
          }),
        ],
      },
    },
    hasher,
  )
}
describe('고정 전기요금 계산과 공급 가격 경계 연결', () => {
  it('DWI-12의 전력 포함 근거를 사용해 별도 국내 전기료를 제외합니다', async () => {
    const fixed = await supplier(),
      result = await evaluateDecisionElectricityCost(electricityInput(), hasher, fixed)
    expect(result.result.total).toEqual({
      status: 'not_applicable',
      reasonCode: 'POWER_ALREADY_INCLUDED',
    })
    expect(result.inputManifest.supplierFingerprint).toBe(fixed.fingerprint)
    expect(result.inputManifest.input.powerInSupplierPrice).toBe('included')
  })
  it('요금·공휴일·계측·세금 정책과 계산 결과를 직렬화하고 재현합니다', async () => {
    const result = await evaluateDecisionElectricityCost(electricityInput(), hasher)
    expect(result.result.total).toEqual({
      status: 'calculated',
      value: { amount: '62480', currency: 'KRW' },
    })
    expect(result).toEqual(await evaluateDecisionElectricityCost(electricityInput(), hasher))
    expect(JSON.parse(JSON.stringify(result))).toEqual(result)
    expect(result.accessValidation).toBe('required_at_caller')
  })
  it('다른 기간이나 변조한 공급 계산을 전력 포함 근거로 사용하지 않습니다', async () => {
    const fixed = await supplier()
    await expect(
      evaluateDecisionElectricityCost(
        {
          ...electricityInput(),
          period: { ...electricityInput().period, end: '2026-10-03T00:00:00+09:00' },
        },
        hasher,
        fixed,
      ),
    ).rejects.toThrow()
    const changed = {
      ...fixed,
      inputManifest: {
        ...fixed.inputManifest,
        scope: { ...fixed.inputManifest.scope, power: 'excluded' as const },
      },
    }
    await expect(
      evaluateDecisionElectricityCost(electricityInput(), hasher, changed),
    ).rejects.toThrow()
  })
})
