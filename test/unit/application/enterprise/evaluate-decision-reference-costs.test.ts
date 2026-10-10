import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { evaluateDecisionReferenceCosts } from '@/application/enterprise/use-cases/evaluate-decision-reference-costs'
import { evaluateDecisionProviderCost } from '@/application/enterprise/use-cases/evaluate-decision-provider-cost'
import { evaluateDecisionElectricityCost } from '@/application/enterprise/use-cases/evaluate-decision-electricity-cost'
import { electricityInput, electricityPeriod } from '../../../support/korean-electricity'
import { laborInput, fxReference } from '../../../support/labor-and-fx'
import { priceRevisionInput } from '../../../support/price-revision'
const hasher = {
  sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
}
async function input() {
  const provider = await evaluateDecisionProviderCost(
    {
      period: electricityPeriod,
      currency: 'USD',
      temporalPolicy: 'effective_period',
      scope: {
        supportPlan: 'standard',
        includedResourceIds: ['power'],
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
  const electricity = await evaluateDecisionElectricityCost(electricityInput(), hasher, provider)
  return {
    period: electricityPeriod,
    reportingCurrency: 'KRW',
    asOf: '2026-09-25',
    fxReferences: [fxReference()],
    labor: [{ ...laborInput(), period: electricityPeriod }],
    provider,
    electricity,
    syntheticDependency: true,
  }
}
describe('공급·전력·인건비와 원통화의 연결', () => {
  it('상위 고정 문서를 검증하고 포함 전력을 다시 더하지 않은 부분합을 환산합니다', async () => {
    const source = await input(),
      result = await evaluateDecisionReferenceCosts(source, hasher)
    expect(result.result.conversion.amount).toBe('83600')
    expect(result.result.conversion.originalTotals).toMatchObject({
      USD: { status: 'calculated', value: { amount: '24', currency: 'USD' } },
      KRW: { status: 'calculated', value: { amount: '50000', currency: 'KRW' } },
    })
    expect(result.result.syntheticDependency).toBe(true)
    expect(result.result.claims).toEqual({
      fullTca: false,
      cashSavings: false,
      actualSalary: false,
    })
    expect(result.inputManifest.labor[0]?.reference.sourcePeriod.start).toBe(
      '2025-01-01T00:00:00+09:00',
    )
    expect(JSON.parse(JSON.stringify(result))).toEqual(result)
    expect(result).toEqual(await evaluateDecisionReferenceCosts(source, hasher))
  })
  it('FX 미확인 총액은 null이며 노동 비용의 알려진 부분합과 원통화를 보존합니다', async () => {
    const result = await evaluateDecisionReferenceCosts(
      { ...(await input()), fxReferences: [] },
      hasher,
    )
    expect(result.result.conversion.amount).toBeNull()
    expect(result.result.conversion.total).toMatchObject({
      status: 'unknown',
      knownPartial: { amount: '50000', currency: 'KRW' },
    })
  })
  it('다른 기간·중복 역할·연결되지 않은 전기요금 문서와 변조한 문서를 거부합니다', async () => {
    const source = await input()
    await expect(
      evaluateDecisionReferenceCosts(
        { ...source, labor: [...source.labor, source.labor[0]!] },
        hasher,
      ),
    ).rejects.toThrow()
    await expect(
      evaluateDecisionReferenceCosts({ ...source, labor: [laborInput()] }, hasher),
    ).rejects.toThrow()
    const unrelated = await evaluateDecisionElectricityCost(electricityInput(), hasher)
    await expect(
      evaluateDecisionReferenceCosts({ ...source, electricity: unrelated }, hasher),
    ).rejects.toThrow()
    const changed = structuredClone(source)
    changed.provider.result.lines[0]!.quantity = '48'
    await expect(evaluateDecisionReferenceCosts(changed, hasher)).rejects.toThrow()
  })
  it('새 환율은 새 가정 문서가 되며 이전 결과를 변경하지 않습니다', async () => {
    const source = await input(),
      previous = await evaluateDecisionReferenceCosts(source, hasher),
      saved = JSON.stringify(previous)
    const next = await evaluateDecisionReferenceCosts(
      {
        ...source,
        fxReferences: [{ ...fxReference(), quoteAmount: '1500', contentHash: 'f'.repeat(64) }],
      },
      hasher,
    )
    expect(next.result.conversion.amount).toBe('86000')
    expect(next.fingerprint).not.toBe(previous.fingerprint)
    expect(JSON.stringify(previous)).toBe(saved)
  })
})
