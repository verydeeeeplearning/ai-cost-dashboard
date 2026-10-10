import { describe, expect, it, vi } from 'vitest'
import { BundledPublicEconomicRegistry } from '@/infrastructure/enterprise/bundled-public-economic-registry'
import { ReadPublicEconomicInputs } from '@/application/enterprise/use-cases/read-public-economic-inputs'
import { evidenceRights, fixedEvidenceRevision } from '../../../support/enterprise-evidence'
import { calculateDecisionProviderCost } from '@/domain/enterprise/decision-provider-unit-cost'
import benchmark from '@/infrastructure/reference-data/benchmarks/2026-09-29-inferencex.json'

const at = '2026-10-11T00:00:00.000Z'
const usage = {
  kind: 'gpu_price' as const,
  purpose: 'cost_estimate' as const,
  period: { start: at, end: '2026-11-11T00:00:00.000Z', timeZone: 'Asia/Seoul' },
  expectedUnit: 'gpu_hour',
  expectedCurrency: 'USD',
  conditions: {
    provider: 'AWS',
    hardwareId: 'h100',
    region: 'us-east-1',
    pricingCondition: 'on_demand',
  },
  temporalPolicy: 'snapshot_reference' as const,
  use: 'internal_report' as const,
}
const unconfirmed = { readCurrent: async () => ({ state: 'unconfirmed' as const, rights: null }) }
describe('고정 공개 자료의 항목 발견과 계산 입력', () => {
  it('벤치마크 값은 같은 고정 곡선과 연결하고 반환 배열의 변경은 원본에 영향을 주지 않는다', async () => {
    const registry = new BundledPublicEconomicRegistry()
    const curve = benchmark.curves[0]!
    const request = {
      kind: 'benchmark' as const,
      revisionId: benchmark.snapshotId,
      itemId: curve.id,
    }
    const result = await registry.readInput(request)
    expect(result).toMatchObject({
      kind: 'benchmark',
      points: curve.points,
      fixed: { revisionId: benchmark.snapshotId, itemId: curve.id },
    })
    if (result?.kind !== 'benchmark') throw new Error('벤치마크 입력이어야 합니다.')
    expect(result.fixed.normalizedHash).toBe((await registry.readFixed(request))!.normalizedHash)
    expect(result.points).not.toBe(curve.points)
    expect(result).not.toHaveProperty('customerQualityConfirmed', true)
  })
  it('사용자가 항목 ID를 입력하지 않아도 조건에 맞는 고정 GPU 항목을 찾는다', async () => {
    const registry = new BundledPublicEconomicRegistry()
    const result = await new ReadPublicEconomicInputs({
      reader: registry,
      access: unconfirmed,
      clock: { now: () => at },
    }).execute(usage)
    expect(result.items).toHaveLength(1)
    expect(result.items[0]).toMatchObject({
      metadata: { itemId: 'aws-h100-on-demand', sourceRevisionId: null },
      input: null,
      assessment: { canEstimate: false },
    })
    expect(result.items[0]!.assessment.reasons).toContain('RIGHTS_UNCONFIRMED')
  })
  it('검사한 고정 단가를 기존 공급 엔진의 공개 가격 개정으로 전달한다', async () => {
    const registry = new BundledPublicEconomicRegistry()
    const reader = {
      list: () => registry.list(),
      listFixedItems: registry.listFixedItems.bind(registry),
      readFixed: async (request: Parameters<typeof registry.readFixed>[0]) => {
        const value = await registry.readFixed(request)
        return value && { ...value, sourceRevisionId: evidenceRights.sourceRevisionId }
      },
      readInput: registry.readInput.bind(registry),
    }
    const rights = fixedEvidenceRevision({
      ...evidenceRights,
      sourceKind: 'official_price' as const,
    })
    const result = await new ReadPublicEconomicInputs({
      reader,
      access: { readCurrent: async () => ({ state: 'available' as const, rights }) },
      clock: { now: () => at },
    }).execute(usage)
    expect(result.items[0]).toMatchObject({
      assessment: { canEstimate: true },
      input: {
        kind: 'gpu_price',
        price: { dimension: 'gpu_hour', unitQuantity: '1', rate: '6.88', currency: 'USD' },
        sourceConfiguration: { gpusPerUnit: 8 },
      },
    })
    const input = result.items[0]!.input!
    if (input.kind !== 'gpu_price') throw new Error('GPU 입력이어야 합니다.')
    expect(input.price.conditions).not.toHaveProperty('gpusPerUnit')
    const computed = calculateDecisionProviderCost({
      period: usage.period,
      currency: 'USD',
      temporalPolicy: 'snapshot_reference',
      selection: {
        query: {
          scope: { kind: 'public' },
          modelId: null,
          optionId: input.price.optionId,
          provider: input.price.provider,
          channel: input.price.channel,
          region: input.price.region,
          valuationDate: '2026-10-11',
        },
        revisions: [input.price],
      },
      scope: { supportPlan: null, includedResourceIds: null, power: 'unknown', taxes: 'unknown' },
      usage: {
        kind: 'gpu',
        units: '1',
        gpusPerUnit: 8,
        billingPeriod: 'hour',
        months: '1',
        hoursPerMonth: '10',
        pricingCondition: 'on_demand',
      },
    })
    expect(computed.subtotal.status).toBe('unknown')
    expect(JSON.stringify(computed)).toContain('PRICE_EFFECTIVE_DATE_UNKNOWN')
    const priceWithFixturePeriod = {
      ...input.price,
      effectiveFrom: '2026-10-01',
      effectiveDateStatus: 'confirmed' as const,
    }
    const fixtureComputed = calculateDecisionProviderCost({
      ...computed.input,
      selection: { ...computed.input.selection, revisions: [priceWithFixturePeriod] },
    })
    expect(fixtureComputed.subtotal.status).toBe('calculated')
    if (fixtureComputed.subtotal.status === 'calculated')
      expect(fixtureComputed.subtotal.value.amount.toString()).toBe('550.4')
    expect(input.price.effectiveFrom).toBeNull()
  })
  it('FX 방향과 기준일을 기존 mapper로 보존하며 없는 자료군은 값 없이 반환한다', async () => {
    const registry = new BundledPublicEconomicRegistry()
    expect(
      await registry.readInput({
        kind: 'exchange_rate',
        revisionId: '2026-06-workbook',
        itemId: 'KRW',
      }),
    ).toMatchObject({
      kind: 'exchange_rate',
      reference: { from: 'USD', to: 'KRW', baseUnits: '1', asOf: '2026-09-25' },
    })
    const result = await new ReadPublicEconomicInputs({
      reader: registry,
      access: unconfirmed,
      clock: { now: () => at },
    }).execute({ ...usage, kind: 'korean_electricity' })
    expect(result).toMatchObject({ items: [], availability: 'not_captured' })
    expect(
      await registry.readInput({
        kind: 'gpu_price',
        revisionId: 'unknown',
        itemId: 'aws-h100-on-demand',
      }),
    ).toBeNull()
  })
  it('전체 GPU 목록은 월만 있는 날짜를 임의의 일자로 바꾸지 않고 조회한다', async () => {
    const registry = new BundledPublicEconomicRegistry()
    const items = await registry.listFixedItems({
      kind: 'gpu_price',
      revisionId: 'gpu-prices-2026-10',
      conditions: {},
      limit: 201,
    })
    expect(items.length).toBeGreaterThan(10)
    const values = await Promise.all(items.map((item) => registry.readFixed(item)))
    const monthly = values.filter((item) => item?.conditions.sourceAsOf)
    expect(monthly.length).toBeGreaterThan(0)
    for (const item of monthly) expect(item!.timestamps.retrievedAt).toBeNull()
  })
  it('계산 입력을 읽는 동안 권리가 철회되면 먼저 읽은 값도 반환하지 않는다', async () => {
    const registry = new BundledPublicEconomicRegistry()
    let withdrawn = false
    const reader = {
      list: () => registry.list(),
      listFixedItems: registry.listFixedItems.bind(registry),
      readFixed: async (request: Parameters<typeof registry.readFixed>[0]) => {
        const value = await registry.readFixed(request)
        return value && { ...value, sourceRevisionId: evidenceRights.sourceRevisionId }
      },
      readInput: async (request: Parameters<typeof registry.readInput>[0]) => {
        const value = await registry.readInput(request)
        withdrawn = true
        return value
      },
    }
    const rights = fixedEvidenceRevision({
      ...evidenceRights,
      sourceKind: 'official_price' as const,
    })
    const result = await new ReadPublicEconomicInputs({
      reader,
      access: {
        readCurrent: async () => ({
          state: withdrawn ? ('withdrawn' as const) : ('available' as const),
          rights,
        }),
      },
      clock: { now: () => at },
    }).execute(usage)
    expect(withdrawn).toBe(true)
    expect(result.items[0]).toMatchObject({
      input: null,
      assessment: { canEstimate: false, status: 'unavailable' },
    })
  })
  it('등록부와 다른 고정 hash를 반환하거나 후보가 상한을 넘으면 잘린 자료로 계산하지 않는다', async () => {
    const registry = new BundledPublicEconomicRegistry()
    const listFixedItems = vi.spyOn(registry, 'listFixedItems')
    listFixedItems.mockResolvedValueOnce([
      {
        kind: 'gpu_price',
        revisionId: 'gpu-prices-2026-10',
        itemId: 'aws-h100-on-demand',
        expectedNormalizedHash: 'f'.repeat(64),
      },
    ])
    const reader = new ReadPublicEconomicInputs({
      reader: registry,
      access: unconfirmed,
      clock: { now: () => at },
    })
    await expect(reader.execute(usage)).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    listFixedItems.mockResolvedValueOnce(
      Array.from({ length: 201 }, () => ({
        kind: 'gpu_price',
        revisionId: 'gpu-prices-2026-10',
        itemId: 'fixture',
      })),
    )
    await expect(reader.execute(usage)).rejects.toMatchObject({ code: 'PAYLOAD_TOO_LARGE' })
    await expect(
      registry.readInput({
        kind: 'gpu_price',
        revisionId: 'gpu-prices-2026-10',
        itemId: 'aws-h100-on-demand',
        expectedNormalizedHash: 'f'.repeat(64),
      }),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('지역 미확인은 후보에 남겨 확인 사유를 보여 주고 서로 다른 지역을 임의 대체하지 않는다', async () => {
    const registry = new BundledPublicEconomicRegistry()
    const reader = new ReadPublicEconomicInputs({
      reader: registry,
      access: unconfirmed,
      clock: { now: () => at },
    })
    const result = await reader.execute({
      ...usage,
      conditions: { hardwareId: 'h100', region: 'ap-northeast-2', pricingCondition: 'on_demand' },
    })
    expect(result.items.some((item) => item.metadata.conditions.provider === 'CoreWeave')).toBe(
      true,
    )
    expect(
      result.items.find((item) => item.metadata.conditions.provider === 'CoreWeave')!.assessment
        .missingConditions,
    ).toContain('region')
    expect(result.items.some((item) => item.metadata.itemId === 'aws-h100-on-demand')).toBe(false)
    expect(result.selection).toBe('candidates_only')
  })
})
