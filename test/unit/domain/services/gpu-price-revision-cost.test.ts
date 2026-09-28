import { describe, expect, it } from 'vitest'
import { createGpuOption, type GpuRental } from '@/domain/entities/deployment-option'
import type { PriceRevision } from '@/domain/platform/catalog/price-revision'
import type { PriceSelection } from '@/domain/platform/catalog/resolve-price'
import { calculateSelfHostCost } from '@/domain/services/self-host-cost'
import { capacityPeriod, gpuOptionProps } from '../../../support/builders'
import { priceRevisionInput } from '../../../support/price-revision'
import { d, usd } from '../../../support/values'

const query = {
  scope: { kind: 'public' as const },
  modelId: null,
  optionId: 'gpu-instance',
  provider: 'GPU provider',
  channel: 'gpu_rental',
  region: 'ap-southeast-1',
  valuationDate: '2026-09-28',
}

function revision(overrides: Partial<PriceRevision> = {}): PriceRevision {
  return priceRevisionInput({
    id: 'gpu-hour-revision',
    modelId: query.modelId,
    optionId: query.optionId,
    provider: query.provider,
    channel: query.channel,
    region: query.region,
    dimension: 'gpu_hour',
    unitQuantity: '1',
    rate: '0.5',
    conditions: {
      commitmentMonths: 12,
      upfrontAmount: '120',
      billingPeriod: 'hour',
      gpusPerUnit: 8,
    },
    ...overrides,
  })
}

function option(
  revisions: readonly PriceRevision[] = [revision()],
  acquisition: Partial<GpuRental> = {},
  selectionQuery: PriceSelection['query'] = query,
) {
  return createGpuOption(
    gpuOptionProps({
      id: query.optionId,
      capacity: {
        headroomFactor: d('1'),
        gpusPerUnit: d('8'),
        throughput: { tokensPerGpuPerMonth: d('1000000000'), source: 'estimated' },
      },
      acquisition: {
        kind: 'rental',
        pricingCondition: 'reserved_1_year',
        billingUnit: 'gpu_hour',
        pricePerUnit: d('99'),
        billedHoursPerMonth: d('720'),
        sourceRef: 'calendar-hours',
        ...acquisition,
      },
      priceSelection: { query: selectionQuery, revisions },
    }),
  )
}

function compute(selected = option(), months = '1') {
  return calculateSelfHostCost(selected, [capacityPeriod('P1', months, '8000000000')]).periods[0]!
    .components.compute!
}

describe('GPU 가격 개정의 실제 현금 지출', () => {
  it('같은 대안의 4-GPU와 8-GPU 가격 후보에서는 실제 8-GPU 구성만 선택한다', () => {
    const selected = option([
      revision({
        id: 'four-gpu-price',
        conditions: {
          commitmentMonths: 12,
          upfrontAmount: '120',
          billingPeriod: 'hour',
          gpusPerUnit: 4,
        },
      }),
      revision(),
    ])
    expect(compute(selected).cost).toMatchObject({ status: 'calculated', value: usd('480') })
  })

  it('8-GPU 구성 단가와 전체 선납액을 1번 적용하고 서로 다른 시간·가격 출처를 보존한다', () => {
    const selected = option()
    expect(selected.acquisition).toMatchObject({
      pricePerUnit: d('0.5'),
      commitmentMonths: d('12'),
      upfrontPerUnit: d('120'),
      sourceRef: 'gpu-hour-revision',
    })
    const result = compute(selected)
    expect(result.cost).toMatchObject({ status: 'calculated', value: usd('480') })
    expect(result.evidence.inputs).toContainEqual({
      name: 'priceRevisionId',
      value: 'gpu-hour-revision',
      sourceRef: 'gpu-hour-revision',
    })
    expect(result.evidence.inputs).toContainEqual({
      name: 'billedHoursPerMonth',
      value: '720',
      unit: 'hours/month',
      sourceRef: 'calendar-hours',
    })
  })

  it('GPU 1개 단가는 구성 가격으로 오인하지 않고 8개의 GPU에 적용한다', () => {
    const result = compute(
      option([
        revision({
          conditions: { commitmentMonths: 12, upfrontAmount: '120', billingPeriod: 'hour' },
        }),
      ]),
    )
    expect(result.cost).toMatchObject({ status: 'calculated', value: usd('3000') })
  })

  it('원화 월 가격과 구성 선납액을 고정 환율로 각각 환산한다', () => {
    const result = compute(
      option(
        [
          revision({
            dimension: 'gpu_month',
            rate: '14000',
            currency: 'KRW',
            conversionFxRevisionId: 'fixed-fx',
            conditions: {
              commitmentMonths: 12,
              upfrontAmount: '168000',
              billingPeriod: 'month',
              gpusPerUnit: 8,
            },
          }),
        ],
        { billingUnit: 'gpu_month' },
        {
          ...query,
          conversionRates: [{ revisionId: 'fixed-fx', currency: 'KRW', perUsd: d('1400') }],
        },
      ),
      '12',
    )
    expect(result.cost).toMatchObject({ status: 'calculated', value: usd('240') })
    expect(result.evidence.inputs).toContainEqual({
      name: 'conversionFxRevisionId',
      value: 'fixed-fx',
      sourceRef: 'gpu-hour-revision',
    })
  })

  it.each([
    { prices: [] as PriceRevision[], code: 'PRICE_MISSING' },
    { prices: [revision(), revision({ id: 'overlapping-price' })], code: 'PRICE_AMBIGUOUS' },
    {
      prices: [revision({ effectiveFrom: null, effectiveDateStatus: 'unknown' })],
      code: 'PRICE_EFFECTIVE_DATE_UNKNOWN',
    },
    {
      prices: [revision({ currency: 'KRW', conversionFxRevisionId: 'missing-fx' })],
      code: 'FX_REQUIRED',
    },
    {
      prices: [revision({ conditions: { commitmentMonths: 12, gpusPerUnit: 4 } })],
      code: 'PRICE_MISSING',
    },
    {
      prices: [revision({ conditions: { commitmentMonths: 12, minimumSeats: 5 } })],
      code: 'PRICE_CONDITION_UNSUPPORTED',
    },
  ])('가격 선택 실패 $code를 정적 단가로 대체하지 않는다', ({ prices, code }) => {
    expect(compute(option(prices)).cost).toMatchObject({ status: 'unknown', reasonCode: code })
  })

  it('새 시간 가격에 월 과금 시간이 없으면 730시간을 가정하지 않고 선납 부분합만 유지한다', () => {
    const result = compute(option(undefined, { billedHoursPerMonth: undefined }))
    expect(result.cost).toMatchObject({
      status: 'unknown',
      missingFields: ['billedHoursPerMonth'],
      knownPartial: usd('120'),
    })
  })

  it('약정의 선납 정보가 없으면 0으로 간주하지 않고 확인한 시간 비용만 유지한다', () => {
    const result = compute(
      option([
        revision({
          conditions: { commitmentMonths: 12, billingPeriod: 'hour', gpusPerUnit: 8 },
        }),
      ]),
    )
    expect(result.cost).toMatchObject({
      status: 'unknown',
      missingFields: ['upfrontPerUnit'],
      knownPartial: usd('360'),
    })
  })

  it('온디맨드 개정도 명시한 과금 시간을 사용하고 시간이 없으면 미산정이다', () => {
    const prices = [revision({ conditions: { billingPeriod: 'hour', gpusPerUnit: 8 } })]
    expect(compute(option(prices, { pricingCondition: 'on_demand' })).cost).toMatchObject({
      status: 'calculated',
      value: usd('360'),
    })
    expect(
      compute(
        option(prices, {
          pricingCondition: 'on_demand',
          billedHoursPerMonth: undefined,
        }),
      ).cost,
    ).toMatchObject({ status: 'unknown', missingFields: ['billedHoursPerMonth'] })
  })

  it('구매 개정은 전체 구성 1개를 구매하고 다음 기간의 같은 수요에는 다시 구매하지 않는다', () => {
    const selected = createGpuOption({
      ...option(),
      acquisition: { kind: 'purchase', pricePerUnit: d('99') },
      priceSelection: {
        query,
        revisions: [
          revision({
            dimension: 'purchase',
            rate: '2000',
            conditions: { billingPeriod: 'one_time', gpusPerUnit: 8 },
          }),
        ],
      },
    })
    const result = calculateSelfHostCost(selected, [
      capacityPeriod('P1', '1', '8000000000'),
      capacityPeriod('P2', '1', '8000000000'),
    ])
    expect(result.periods.map(({ total }) => total)).toEqual([
      { status: 'calculated', value: usd('2000') },
      { status: 'calculated', value: usd('0') },
    ])
  })

  it('다른 대안의 가격 선택은 생성 경계에서 거부하며 고정 후보는 불변 복사한다', () => {
    expect(() => option(undefined, {}, { ...query, optionId: 'another-option' })).toThrow()
    const prices = [revision()]
    const selected = option(prices)
    prices[0] = revision({ rate: '9' })
    expect(compute(selected).cost).toMatchObject({ status: 'calculated', value: usd('480') })
    expect(Object.isFrozen(selected.priceSelection?.revisions)).toBe(true)
  })

  it('약정 조건을 변경하면 원래 개정을 유지하고 새 조건의 개정을 다시 선택한다', () => {
    const original = option([
      revision(),
      revision({
        id: 'gpu-monthly-contract',
        rate: '1',
        conditions: {
          commitmentMonths: 1,
          upfrontAmount: '0',
          billingPeriod: 'hour',
          gpusPerUnit: 8,
        },
      }),
    ])
    const repriced = createGpuOption({
      ...original,
      acquisition: {
        kind: 'rental',
        pricingCondition: 'reserved_1_month',
        billingUnit: 'gpu_hour',
        billedHoursPerMonth: d('720'),
      },
    })
    expect(compute(original).cost).toMatchObject({ status: 'calculated', value: usd('480') })
    expect(compute(repriced).cost).toMatchObject({ status: 'calculated', value: usd('720') })
  })
})
