import { describe, expect, it } from 'vitest'
import { Decimal } from '@/domain/value-objects/decimal'
import { projectThroughput, sizeProvisionedCapacity } from '@/domain/goodput/throughput'

const input = {
  throughputBasis: 'raw_measured' as const,
  value: '100',
  physicalChips: 2,
  hours: '730',
  includedLossDimensions: [],
  factors: [
    { value: '0.5', dimensions: ['demand_idle' as const] },
    { value: '0.9', dimensions: ['outage' as const] },
    { value: '0.8', dimensions: ['network' as const] },
  ],
}
describe('처리량 표현과 손실 중복', () => {
  it('선언한 시간·물리 칩·중복 없는 계수만 곱한다', () => {
    expect(projectThroughput(input).quantity.toString()).toBe('189216000')
    expect(projectThroughput(input).interpretation).toBe('scenario')
  })
  it('이미 가동률이 반영된 기간 처리량에 시간을 다시 곱하지 않는다', () => {
    expect(
      projectThroughput({
        ...input,
        throughputBasis: 'effective_monthly_estimate',
        value: '1000',
        includedLossDimensions: ['demand_idle'],
        factors: [{ value: '0.9', dimensions: ['network'] }],
      }).quantity.toString(),
    ).toBe('1800')
  })
  it('이미 포함한 손실과 두 계수에 중복된 손실을 거부한다', () => {
    expect(() => projectThroughput({ ...input, includedLossDimensions: ['demand_idle'] })).toThrow()
    expect(() =>
      projectThroughput({
        ...input,
        factors: [
          { value: '0.9', dimensions: ['outage'] },
          { value: '0.8', dimensions: ['outage'] },
        ],
      }),
    ).toThrow()
  })
  it('전체 관측 기간 처리량에는 칩 수와 시간을 다시 곱하지 않는다', () => {
    expect(
      projectThroughput({
        ...input,
        throughputBasis: 'observed_effective',
        value: '123',
        factors: [],
      }).quantity.toString(),
    ).toBe('123')
    expect(
      projectThroughput({ ...input, throughputBasis: 'observed_effective', factors: [] })
        .interpretation,
    ).toBe('effective_observation')
    expect(() => projectThroughput({ ...input, throughputBasis: 'observed_effective' })).toThrow()
  })
  it.each(['-0.1', '1.1', '1e-3'])('허용 범위 밖의 계수 %s를 거부한다', (value) => {
    expect(() =>
      projectThroughput({ ...input, factors: [{ value, dimensions: ['network'] }] }),
    ).toThrow()
  })
  it('0 용량은 수요 0과 수요 미충족을 구분한다', () => {
    expect(
      sizeProvisionedCapacity({
        demand: Decimal.ZERO,
        perChipQuantity: Decimal.ZERO,
        rentalUnit: 8,
      }).status,
    ).toBe('calculated')
    expect(
      sizeProvisionedCapacity({
        demand: Decimal.ONE,
        perChipQuantity: Decimal.ZERO,
        rentalUnit: 8,
      }),
    ).toMatchObject({ status: 'unknown', reasonCode: 'ZERO_CAPACITY' })
  })
  it('올림 전에 반올림하지 않고 최소 임대 단위와 잔여 약정을 적용한다', () => {
    expect(
      sizeProvisionedCapacity({
        demand: Decimal.parse('2'),
        perChipQuantity: Decimal.parse('1.999999999999'),
        rentalUnit: 8,
      }),
    ).toMatchObject({ requiredChips: 2n, provisionedChips: 8n })
    expect(
      sizeProvisionedCapacity({
        demand: Decimal.ZERO,
        perChipQuantity: Decimal.ONE,
        rentalUnit: 8,
        minimumCommittedChips: 10,
      }),
    ).toMatchObject({ requiredChips: 0n, provisionedChips: 16n })
  })
})
