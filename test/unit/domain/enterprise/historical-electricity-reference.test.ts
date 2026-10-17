import { expect, it } from 'vitest'
import { calculateHistoricalElectricityReference } from '@/domain/enterprise/historical-electricity-reference'
import { electricityInput, electricityTariff } from '../../../support/korean-electricity'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'

const tariff = () => {
  const { effectivePeriod: unused, ...reference } = electricityTariff()
  void unused
  return {
    ...reference,
    syntheticDependency: false,
    sourceDate: '2024-07-01',
    basicKrwPerKw: '7170',
    adjustments: null,
    bands: [{ ...reference.bands[0]!, startMinute: 0, endMinute: 1440, krwPerKwh: '98.6' }],
  }
}

it('과거 공개 요금의 확인 부분만 기존 전력 산술로 계산하고 조정·세금은 미확인으로 보존합니다', () => {
  const source = electricityInput()
  const { tariffs: unused, ...profile } = source
  void unused
  const result = calculateHistoricalElectricityReference({
    profile: { ...profile, invoicePolicy: null },
    reference: tariff(),
    adoption: {
      temporalPolicy: 'historical_snapshot_reference',
      reason: '합성 시연의 명시 과거 참고 요금입니다.',
    },
  })
  expect(result.result.total.status).toBe('unknown')
  if (result.result.total.status !== 'unknown') throw new Error('미확인 누락')
  expect(result.result.total.knownPartial).toEqual(Money.of(Decimal.parse('752496'), 'KRW'))
  expect(result.serviceCost.status).toBe('unknown')
  if (result.serviceCost.status !== 'unknown') throw new Error('미확인 누락')
  expect(result.serviceCost.knownPartial).toEqual(Money.of(Decimal.parse('393996'), 'KRW'))
  expect(result.materializable).toBe(true)
  expect(result.reference.sourceDate).toBe('2024-07-01')
  expect(result.currentTariffConfirmed).toBe(false)
})

it('임대 단가에 포함된 전력과 포함 여부 미확인은 별도 전력 원장을 만들 수 없습니다', () => {
  const { tariffs: unused, ...profile } = electricityInput()
  void unused
  for (const powerInSupplierPrice of ['included', 'unknown'] as const) {
    const result = calculateHistoricalElectricityReference({
      profile: { ...profile, powerInSupplierPrice },
      reference: tariff(),
      adoption: {
        temporalPolicy: 'historical_snapshot_reference',
        reason: '고정 시연 정책입니다.',
      },
    })
    expect(result.materializable).toBe(false)
  }
})

it('요금 선택·지역이 다른 고정 profile을 공개 요금에 임의로 덮어쓰지 않습니다', () => {
  const { tariffs: unused, ...profile } = electricityInput()
  void unused
  expect(() =>
    calculateHistoricalElectricityReference({
      profile: { ...profile, profile: { ...profile.profile!, region: 'different' } },
      reference: tariff(),
      adoption: {
        temporalPolicy: 'historical_snapshot_reference',
        reason: '고정 시연 정책입니다.',
      },
    }),
  ).toThrow()
})
