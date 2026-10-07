import { describe, expect, it } from 'vitest'
import {
  energyFromPower,
  energyFromTokens,
  physicalChipCount,
  facilityEnergy,
} from '@/domain/goodput/energy-boundary'

const integrated = {
  mode: 'integrated' as const,
  prefillIds: ['gpu-1', 'gpu-2'],
  decodeIds: ['gpu-1', 'gpu-2'],
}
describe('전력과 에너지의 측정 경계', () => {
  it('통합 엔진의 같은 물리 칩은 한 번만 센다', () => {
    expect(physicalChipCount(integrated)).toBe(2)
    expect(
      physicalChipCount({
        mode: 'disaggregated',
        prefillIds: ['prefill-1'],
        decodeIds: ['decode-1', 'decode-2'],
      }),
    ).toBe(3)
    expect(() => physicalChipCount({ ...integrated, mode: 'disaggregated' })).toThrow()
  })
  it('평균 GPU 250W × 2개 × 10시간은 GPU 경계의 5kWh이다', () => {
    const energy = energyFromPower({
      chips: integrated,
      wattsPerChip: '250',
      hours: '10',
      basis: 'measured',
      validation: 'validated',
    })
    expect(energy.status).toBe('calculated')
    if (energy.status === 'calculated') {
      expect(energy.kwh.toString()).toBe('5')
      expect(energy.boundary).toBe('gpu')
    }
    expect(facilityEnergy(energy, '1.2')).toMatchObject({
      status: 'unknown',
      reasonCode: 'IT_ENERGY_UNCONFIRMED',
    })
  })
  it('같은 토큰 분모의 0.5J × 7,200,000토큰은 1kWh이다', () => {
    const energy = energyFromTokens({
      joulesPerToken: '0.5',
      metricTokenBasis: 'output',
      usageTokenBasis: 'output',
      tokens: '7200000',
      boundary: 'gpu',
      validation: 'validated',
    })
    if (energy.status === 'calculated') expect(energy.kwh.toString()).toBe('1')
    expect(() =>
      energyFromTokens({
        joulesPerToken: '0.5',
        metricTokenBasis: 'output',
        usageTokenBasis: 'total',
        tokens: '7200000',
        boundary: 'gpu',
        validation: 'validated',
      }),
    ).toThrow()
  })
  it('IT 에너지에만 PUE를 적용하고 시설 에너지에 재적용하지 않는다', () => {
    const it = energyFromTokens({
      joulesPerToken: '1',
      metricTokenBasis: 'total',
      usageTokenBasis: 'total',
      tokens: '3600000',
      boundary: 'it',
      validation: 'validated',
    })
    const facility = facilityEnergy(it, '1.2')
    if (facility.status === 'calculated') expect(facility.kwh.toString()).toBe('1.2')
    expect(() => facilityEnergy(facility, '1.2')).toThrow()
    expect(facilityEnergy(it, null)).toMatchObject({
      status: 'unknown',
      reasonCode: 'PUE_UNCONFIRMED',
    })
  })
  it('0·미입수·정격 추정·검증 미확인을 별도로 보존한다', () => {
    const base = {
      chips: integrated,
      hours: '10',
      basis: 'measured' as const,
      validation: 'validated' as const,
    }
    const zero = energyFromPower({ ...base, wattsPerChip: '0' })
    if (zero.status === 'calculated') expect(zero.kwh.toString()).toBe('0')
    expect(energyFromPower({ ...base, wattsPerChip: null }).status).toBe('unknown')
    expect(
      energyFromPower({ ...base, wattsPerChip: '250', basis: 'rated_estimate' }),
    ).toMatchObject({ interpretation: 'rated_scenario' })
    expect(
      energyFromPower({ ...base, wattsPerChip: '250', validation: 'unconfirmed' }),
    ).toMatchObject({ validation: 'unconfirmed', interpretation: 'unverified_reference' })
  })
})
