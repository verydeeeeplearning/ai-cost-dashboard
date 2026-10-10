import { describe, expect, it } from 'vitest'
import {
  calculateKoreanElectricityCost,
  compareKoreanElectricityBasicCosts,
} from '@/domain/enterprise/korean-electricity-cost'
import {
  electricityInput,
  electricityPeriod,
  electricityTariff,
} from '../../../support/korean-electricity'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
const krw = (value: string) => ({
  status: 'calculated',
  value: Money.of(Decimal.parse(value), 'KRW'),
})

describe('국내 전력 비용과 회피 가능한 기본요금', () => {
  it('지원 상한 안의 큰 요금 후보 목록도 호출 스택 오류 대신 모호한 요금으로 반환합니다', () => {
    const input = electricityInput(),
      tariff = electricityTariff()
    const tariffs = Array.from({ length: 64 }, (_, index) => ({
      ...tariff,
      id: `tariff-${index}`,
      bands: Array.from({ length: 1000 }, (_, band) => ({
        ...tariff.bands[0]!,
        id: `band-${band}`,
        endMinute: 1440,
      })),
    }))
    expect(calculateKoreanElectricityCost({ ...input, tariffs }).energy.status).toBe('unknown')
  })
  it('DBE-13: 전력 포함 임대에는 국내 전기료를 별도로 더하지 않습니다', () => {
    const result = calculateKoreanElectricityCost({
      ...electricityInput(),
      powerInSupplierPrice: 'included',
    })
    expect(result.total).toMatchObject({
      status: 'not_applicable',
      reasonCode: 'POWER_ALREADY_INCLUDED',
    })
    expect(result.segments).toHaveLength(0)
  })
  it('DBE-14: 두 시간대에 IT 전력·PUE·사용량·조정·세금을 한 번씩 적용합니다', () => {
    const result = calculateKoreanElectricityCost(electricityInput())
    // 시설 전력 10kW×24h×1.5=360kWh; 180×100+180×200=54000
    expect(result.energy).toEqual(krw('54000'))
    expect(result.adjustments).toEqual(krw('1800'))
    expect(result.basic).toEqual(krw('1000'))
    expect(result.allocatedBasic).toEqual(krw('500'))
    expect(result.taxes).toEqual(krw('5680'))
    expect(result.total).toEqual(krw('62480'))
    expect(result.segments.map((v) => v.facilityKwh)).toEqual(['180', '180'])
    expect(result.segments.map((v) => v.bandId)).toEqual(['off-peak', 'peak'])
    expect(result.syntheticDependency).toBe(true)
  })
  it('DBE-15: 효력 변경을 구분하고 현재 요금을 과거 구간에 소급하지 않습니다', () => {
    const input = electricityInput(),
      change = '2026-10-01T12:00:00+09:00'
    const first = { ...electricityTariff(), effectivePeriod: { ...electricityPeriod, end: change } }
    const next = {
      ...electricityTariff(),
      id: 'synthetic-tariff-b',
      contentHash: 'b'.repeat(64),
      effectivePeriod: { ...electricityPeriod, start: change },
      bands: electricityTariff().bands.map((v) => ({ ...v, krwPerKwh: '300' })),
    }
    const result = calculateKoreanElectricityCost({
      ...input,
      tariffs: [first, next],
      basicCharges: [],
    })
    expect(result.energy).toEqual(krw('72000'))
    expect(result.segments.map((v) => v.tariffId)).toEqual([
      'synthetic-tariff-a',
      'synthetic-tariff-b',
    ])
    expect(result.total.status).toBe('unknown')
  })
  it('DBE-16: 배부율만 줄어든 기본요금을 현금 절감으로 표시하지 않습니다', () => {
    const input = electricityInput(),
      before = calculateKoreanElectricityCost(input)
    const after = calculateKoreanElectricityCost({
      ...input,
      basicCharges: input.basicCharges.map((v) => ({ ...v, allocationShare: '0.2' })),
    })
    expect(compareKoreanElectricityBasicCosts(before, after)).toMatchObject({
      allocatedReduction: krw('300'),
      billingReductionEstimate: krw('0'),
      avoidableCash: krw('0'),
      realizedSavings: false,
    })
  })
  it('계약전력을 요금적용전력으로 대체하지 않고 사용량 부분합을 보존합니다', () => {
    const input = electricityInput()
    const result = calculateKoreanElectricityCost({
      ...input,
      basicCharges: input.basicCharges.map((v) => ({ ...v, billingDemandKw: null })),
    })
    expect(result.basic).toMatchObject({
      status: 'unknown',
      missingFields: expect.arrayContaining(['billingDemandKw']),
    })
    expect(result.energy).toEqual(krw('54000'))
    expect(result.total.status).toBe('unknown')
  })
  it('시설 계측에 PUE를 다시 곱하지 않고 GPU 전력만으로 시설 전체 전력을 확정하지 않습니다', () => {
    const input = electricityInput(),
      original = input.energy[0]!
    expect(() =>
      calculateKoreanElectricityCost({ ...input, energy: [{ ...original, boundary: 'facility' }] }),
    ).toThrow()
    const facility = calculateKoreanElectricityCost({
      ...input,
      energy: [{ ...original, boundary: 'facility', pue: null }],
    })
    expect(facility.energy).toEqual(krw('36000'))
    expect(
      calculateKoreanElectricityCost({ ...input, energy: [{ ...original, boundary: 'gpu' }] })
        .energy.status,
    ).toBe('unknown')
  })
  it('시간대 분포 없는 계측 총량은 가장 싼 요금으로 확정하지 않고 범위를 반환합니다', () => {
    const input = electricityInput(),
      original = input.energy[0]!
    const result = calculateKoreanElectricityCost({
      ...input,
      energy: [
        {
          ...original,
          boundary: 'facility',
          pue: null,
          reading: { kind: 'kwh', value: '360', basis: 'metered' },
          distribution: 'unknown',
        },
      ],
    })
    expect(result.energy.status).toBe('unknown')
    expect(result.energyRange).toEqual({
      low: krw('36000'),
      high: krw('72000'),
      scope: 'energy_only',
    })
  })
  it('달력·프로필·요금 누락과 중복 개정을 임의 선택으로 숨기지 않습니다', () => {
    const input = electricityInput()
    expect(calculateKoreanElectricityCost({ ...input, calendar: null }).energy.status).toBe(
      'unknown',
    )
    expect(calculateKoreanElectricityCost({ ...input, profile: null }).total.status).toBe('unknown')
    expect(calculateKoreanElectricityCost({ ...input, tariffs: [] }).energy.status).toBe('unknown')
    expect(
      calculateKoreanElectricityCost({
        ...input,
        tariffs: [...input.tariffs, { ...electricityTariff(), id: 'overlap' }],
      }).energy.status,
    ).toBe('unknown')
  })
  it('전력 포함 여부 미확인과 코로케이션 계약을 한전 요금으로 덮어쓰지 않습니다', () => {
    const input = electricityInput()
    expect(
      calculateKoreanElectricityCost({ ...input, powerInSupplierPrice: 'unknown' }).total,
    ).toMatchObject({ status: 'unknown', reasonCode: 'POWER_INCLUSION_UNCONFIRMED' })
    expect(
      calculateKoreanElectricityCost({ ...input, supply: 'colocation_contract' }).total,
    ).toMatchObject({ status: 'unknown', reasonCode: 'COLOCATION_CONTRACT_REQUIRED' })
  })
  it('계측 구간의 중복과 잘못된 PUE·TDP의 평균 전력 전환을 거부합니다', () => {
    const input = electricityInput()
    expect(() =>
      calculateKoreanElectricityCost({
        ...input,
        energy: [...input.energy, { ...input.energy[0]!, id: 'duplicate-meter' }],
      }),
    ).toThrow()
    expect(() =>
      calculateKoreanElectricityCost({ ...input, energy: [{ ...input.energy[0]!, pue: '0.9' }] }),
    ).toThrow()
    expect(() =>
      calculateKoreanElectricityCost({
        ...input,
        energy: [
          {
            ...input.energy[0]!,
            reading: { kind: 'average_kw', value: '10', basis: 'tdp' as never },
          },
        ],
      }),
    ).toThrow()
  })
  it('공휴일 개정의 날짜를 사용하고 요금에 포함된 조정액은 다시 더하지 않습니다', () => {
    const input = electricityInput(),
      tariff = electricityTariff()
    const result = calculateKoreanElectricityCost({
      ...input,
      calendar: { ...input.calendar!, holidays: ['2026-10-01'] },
      tariffs: [
        {
          ...tariff,
          bands: [
            ...tariff.bands.map((v) => ({
              ...v,
              days: ['weekday', 'saturday', 'sunday'] as const,
            })),
            {
              id: 'holiday',
              season: 'fixture-autumn',
              months: [10],
              days: ['holiday'],
              startMinute: 0,
              endMinute: 1440,
              krwPerKwh: '50',
            },
          ],
          adjustments: [{ id: 'included-fuel', krwPerKwh: '5', includedInEnergyRate: true }],
        },
      ],
    })
    expect(result.energy).toEqual(krw('18000'))
    expect(result.adjustments.status).toBe('not_applicable')
  })
  it('음수 조정액과 청구 단위 절사를 세금·합계에 각각 한 번 적용합니다', () => {
    const input = electricityInput()
    const result = calculateKoreanElectricityCost({
      ...input,
      tariffs: [
        {
          ...electricityTariff(),
          adjustments: [{ id: 'credit', krwPerKwh: '-0.333', includedInEnergyRate: false }],
        },
      ],
      invoicePolicy: {
        ...input.invoicePolicy!,
        taxes: [
          {
            id: 'tax',
            rate: '0.1',
            basis: ['basic', 'energy', 'adjustments'],
            rounding: { mode: 'floor', unit: '1' },
          },
        ],
        rounding: { mode: 'floor', unit: '10' },
      },
    })
    // 1000+54000-119.88=54880.12; 세금 5488; 합계 60368.12 → 60360
    expect(result.adjustments).toEqual(krw('-119.88'))
    expect(result.taxes).toEqual(krw('5488'))
    expect(result.total).toEqual(krw('60360'))
  })
  it('일부 시간의 전력량만 있어도 전체 기간이 채워졌다고 표시하지 않습니다', () => {
    const input = electricityInput()
    const result = calculateKoreanElectricityCost({
      ...input,
      energy: [
        { ...input.energy[0]!, period: { ...electricityPeriod, end: '2026-10-01T12:00:00+09:00' } },
      ],
    })
    expect(result.energy).toMatchObject({
      status: 'unknown',
      knownPartial: Money.of(Decimal.parse('18000'), 'KRW'),
    })
    expect(result.total.status).toBe('unknown')
  })
  it('요금 규칙이 빠지면 계산 가능한 항목을 실제 청구 부분합으로 확정하지 않습니다', () => {
    const input = electricityInput()
    const result = calculateKoreanElectricityCost({
      ...input,
      tariffs: [{ ...electricityTariff(), unsupportedRules: ['AUTO_MINIMUM_TARIFF_COMPARISON'] }],
    })
    expect(result.energy).toEqual(krw('54000'))
    expect(result.total).toMatchObject({
      status: 'unknown',
      reasonCode: 'TARIFF_RULES_UNCONFIRMED',
    })
    expect(result.total).not.toHaveProperty('knownPartial')
  })
  it('달력상 여러 날이어도 전 구간 단가가 같으면 총량만으로 전력량 비용을 계산합니다', () => {
    const input = electricityInput(),
      period = { ...electricityPeriod, end: '2026-10-03T00:00:00+09:00' }
    const result = calculateKoreanElectricityCost({
      ...input,
      period,
      energy: [
        {
          ...input.energy[0]!,
          period,
          boundary: 'facility',
          pue: null,
          reading: { kind: 'kwh', value: '360', basis: 'metered' },
          distribution: 'unknown',
        },
      ],
      tariffs: [
        {
          ...electricityTariff(),
          bands: [{ ...electricityTariff().bands[0]!, endMinute: 1440, krwPerKwh: '100' }],
        },
      ],
      basicCharges: [],
    })
    expect(result.energy).toEqual(krw('36000'))
    expect(result.readings[0]).toMatchObject({
      readingId: 'meter-1',
      facilityKwh: '360',
      energy: krw('36000'),
      distribution: 'not_required',
    })
    expect(result.segments.every((v) => v.facilityKwh === null)).toBe(true)
  })
  it('기본요금이 감소하는 가정도 실제 계약 변경 근거 없이 회피 현금으로 확정하지 않습니다', () => {
    const input = electricityInput(),
      before = calculateKoreanElectricityCost(input)
    const after = calculateKoreanElectricityCost({
      ...input,
      basicCharges: input.basicCharges.map((v) => ({ ...v, billingDemandKw: '80' })),
    })
    expect(compareKoreanElectricityBasicCosts(before, after)).toMatchObject({
      billingReductionEstimate: krw('200'),
      avoidableCash: { status: 'unknown', reasonCode: 'CONTRACT_CASH_EFFECT_UNCONFIRMED' },
    })
  })
})
