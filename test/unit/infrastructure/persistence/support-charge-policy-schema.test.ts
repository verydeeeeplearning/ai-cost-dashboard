import { describe, expect, it } from 'vitest'
import { parseSupportChargePolicy } from '@/infrastructure/persistence/support-charge-policy-schema'
import { supportFixture } from '../../../support/tca/support-charge-fixture'

const common = {
  version: 1,
  currency: 'USD',
  rateBasis: 'declared_assumption',
  minimumAmount: null,
  maximumAmount: null,
}
describe('T09 신규 지원료 정책의 엄격한 저장 reader', () => {
  it.each([
    { ...common, kind: 'fixed', amount: '00049.9500' },
    { ...common, kind: 'rate', rate: '00.1000' },
    {
      ...common,
      kind: 'graduated',
      tiers: [
        { upTo: '01000', rate: '0.100' },
        { upTo: null, rate: '0.050' },
      ],
    },
    { ...common, kind: 'volume', tiers: [{ upTo: null, rate: '0.02' }] },
  ])('$kind 정책의 JSON 왕복과 canonical 숫자 문자열을 보존한다', (policy) => {
    const parsed = parseSupportChargePolicy(JSON.parse(JSON.stringify(policy)))
    expect(parseSupportChargePolicy(JSON.parse(JSON.stringify(parsed)))).toEqual(parsed)
    if (parsed.kind === 'fixed') expect(parsed.amount).toBe('49.95')
    if (parsed.kind === 'rate') expect(parsed.rate).toBe('0.1')
    if (parsed.kind === 'graduated') expect(parsed.tiers[0]).toEqual({ upTo: '1000', rate: '0.1' })
  })
  it.each([
    { ...common, kind: 'rate', rate: 0.1 },
    { ...common, kind: 'rate', rate: '1e-1' },
    { ...common, kind: 'rate', rate: '-0.1' },
    { ...common, kind: 'rate', rate: '0.1000000000001' },
    { ...common, kind: 'fixed', amount: '10', rate: '0.1' },
    { ...common, kind: 'fixed', amount: '10', discount: '0.1' },
    { ...common, version: 2, kind: 'rate', rate: '0.1' },
    { ...supportFixture().policy, tiers: [{ upTo: null, rate: '0.1', fee: '1' }] },
  ])('지원 범위 밖 값·추가 필드를 조용히 버리지 않는다: %j', (policy) => {
    expect(() => parseSupportChargePolicy(policy)).toThrow()
  })
  it('구간·하한·상한의 의미상 잘못된 값도 저장 전에 거부한다', () => {
    expect(() =>
      parseSupportChargePolicy({
        ...common,
        kind: 'rate',
        rate: '0.1',
        minimumAmount: '20',
        maximumAmount: '10',
      }),
    ).toThrow()
    expect(() =>
      parseSupportChargePolicy({
        ...common,
        kind: 'volume',
        tiers: [{ upTo: '1000', rate: '0.1' }],
      }),
    ).toThrow()
  })
})
