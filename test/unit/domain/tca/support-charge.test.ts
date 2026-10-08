import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { calculateSupportCharge, type SupportChargeInput } from '@/domain/tca/support-charge'
import { calculatedCost, unknownCost, notApplicableCost } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import { canonicalJson } from '@/application/mappers/canonical-json'
import {
  supportFixture,
  supportBaseLine,
  supportId,
} from '../../../support/tca/support-charge-fixture'

const amount = (input: SupportChargeInput) => {
  const cost = calculateSupportCharge(input).cost
  expect(cost.status).toBe('calculated')
  return cost.status === 'calculated' ? cost.value.amount.toString() : null
}
const rate = (base = '1000'): SupportChargeInput => {
  const f = supportFixture(base)
  return { ...f, policy: { ...f.policy, kind: 'rate', rate: '0.1' } }
}
describe('T09 지원료 적용 모수·구간의 독립 합성 oracle', () => {
  it.each([
    ['999.99', '99.999', '99.999'],
    ['1000', '100', '100'],
    ['1000.01', '100.0005', '50.0005'],
    ['4999.99', '299.9995', '249.9995'],
    ['5000', '300', '250'],
    ['5000.01', '300.0002', '100.0002'],
    ['6000', '320', '120'],
  ])('모수 %s의 graduated %s와 volume %s를 구분한다', (base, graduated, volume) => {
    const f = supportFixture(base)
    expect(amount(f)).toBe(graduated)
    expect(amount({ ...f, policy: { ...f.policy, kind: 'volume' } })).toBe(volume)
  })

  it('명시한 행만 모수에 합하고 제외 행의 미입수를 합산하지 않는다', () => {
    const f = rate()
    const first = calculateSupportCharge(f)
    expect(first.base.status === 'calculated' && first.base.value.amount.toString()).toBe('1000')
    expect(amount(f)).toBe('100')
    const changed = {
      ...f,
      lines: [f.lines[0]!, { ...f.lines[1]!, cost: unknownCost('MISSING', ['amount']) }],
    }
    expect(amount(changed)).toBe('100')
    expect(amount({ ...f, baseLineIds: [supportId(1), supportId(2)] })).toBe('150')
    expect(first.includedBaseLineIds).toEqual([supportId(1)])
    expect(first.excludedBaseLineIds).toEqual([supportId(2)])
  })

  it('기본료·최소액은 하한이고 상한을 마지막에 적용한다', () => {
    const f = rate()
    expect(amount({ ...f, policy: { ...f.policy, minimumAmount: '125' } })).toBe('125')
    expect(amount({ ...f, policy: { ...f.policy, maximumAmount: '80' } })).toBe('80')
    const bounded = { ...f, policy: { ...f.policy, minimumAmount: '125', maximumAmount: '150' } }
    expect(amount(bounded)).toBe('125')
    expect(calculateSupportCharge(bounded).appliedMinimum).toBe(true)
    expect(
      calculateSupportCharge({ ...f, policy: { ...f.policy, maximumAmount: '80' } }).appliedMaximum,
    ).toBe(true)
  })

  it('정액 정책은 비용 모수 없이 명시 금액을 반환한다', () => {
    const f = rate()
    expect(
      amount({
        ...f,
        lines: [],
        baseLineIds: [],
        policy: { ...f.policy, kind: 'fixed', amount: '49.95' },
      }),
    ).toBe('49.95')
    expect(() =>
      calculateSupportCharge({
        ...f,
        policy: { ...f.policy, kind: 'fixed', amount: '49.95' },
      }),
    ).toThrow()
  })

  it('모수의 실제 0·미입수·적용 불가·누락 참조를 구분한다', () => {
    const f = rate('0')
    expect(amount(f)).toBe('0')
    expect(amount({ ...f, policy: { ...f.policy, minimumAmount: '25' } })).toBe('25')
    const unknown = calculateSupportCharge({
      ...f,
      lines: [
        {
          ...f.lines[0]!,
          cost: unknownCost('MISSING', ['amount'], Money.of(Decimal.parse('8'), 'USD')),
        },
      ],
    })
    expect(unknown.base).toMatchObject({ status: 'unknown', knownPartial: { currency: 'USD' } })
    expect(unknown.cost).toMatchObject({ status: 'unknown' })
    expect('knownPartial' in unknown.cost).toBe(false)
    expect(
      calculateSupportCharge({
        ...f,
        lines: [{ ...f.lines[0]!, cost: notApplicableCost('NOT_IN_SCOPE') }],
      }).cost.status,
    ).toBe('not_applicable')
    expect(calculateSupportCharge({ ...f, lines: [] }).cost).toMatchObject({
      status: 'unknown',
      reasonCode: 'SUPPORT_BASE_LINE_MISSING',
    })
    expect(() => calculateSupportCharge({ ...f, baseLineIds: [] })).toThrow()
  })

  it.each([
    ['currency', { currency: 'KRW' }],
    ['unit', { unit: 'request' }],
    ['period', { period: { ...supportFixture().period, end: '2026-12-01T00:00:00Z' } }],
    ['timeZone', { period: { ...supportFixture().period, timeZone: 'Asia/Seoul' } }],
    ['organization', { organizationId: supportId(202) }],
    ['mode', { dataMode: 'customer' }],
    ['moneyCurrency', { cost: calculatedCost(Money.of(Decimal.parse('1000'), 'KRW')) }],
  ])('%s 불일치에서 변환 근거 없는 지원료를 거부한다', (_name, patch) => {
    const f = rate()
    expect(() =>
      calculateSupportCharge({
        ...f,
        lines: [{ ...f.lines[0]!, ...patch }] as SupportChargeInput['lines'],
      }),
    ).toThrow()
  })

  it('정책 통화·버전·음수 요율·음수 모수·최소/최대 역전을 거부한다', () => {
    const f = rate()
    for (const patch of [
      { currency: 'KRW' },
      { version: 2 },
      { rate: '-0.1' },
      { minimumAmount: '200', maximumAmount: '100' },
      { minimumAmount: '-1' },
      { maximumAmount: '-1' },
      { rateBasis: 'unconfirmed' },
      { kind: 'implicit_discount' },
    ])
      expect(() =>
        calculateSupportCharge({
          ...f,
          policy: { ...f.policy, ...patch } as SupportChargeInput['policy'],
        }),
      ).toThrow()
    expect(() => amount(rate('-1'))).toThrow()
  })

  it.each(
    [
      [],
      [{ upTo: '1000', rate: '0.1' }],
      [
        { upTo: '0', rate: '0.1' },
        { upTo: null, rate: '0.1' },
      ],
      [
        { upTo: '1000', rate: '0.1' },
        { upTo: '1000', rate: '0.2' },
        { upTo: null, rate: '0.1' },
      ],
      [
        { upTo: null, rate: '0.1' },
        { upTo: '1000', rate: '0.1' },
      ],
      [{ upTo: null, rate: '-0.1' }],
    ].map((tiers) => ({ tiers })),
  )('유효하지 않은 구간 $tiers는 최종 단가로 조용히 대체하지 않는다', ({ tiers }) => {
    const f = supportFixture()
    expect(() =>
      calculateSupportCharge({ ...f, policy: { ...f.policy, kind: 'graduated', tiers } }),
    ).toThrow()
  })

  it('자기 참조·간접 순환·다른 지원 행의 순환을 거부한다', () => {
    const f = rate()
    expect(() => calculateSupportCharge({ ...f, baseLineIds: [f.supportLineId] })).toThrow()
    expect(() =>
      calculateSupportCharge({
        ...f,
        lines: [{ ...f.lines[0]!, dependsOnLineIds: [f.supportLineId] }],
      }),
    ).toThrow()
    expect(() =>
      calculateSupportCharge({
        ...f,
        lines: [
          { ...f.lines[0]!, dependsOnLineIds: [supportId(2)] },
          { ...f.lines[1]!, dependsOnLineIds: [supportId(1)] },
        ],
      }),
    ).toThrow()
  })

  it('중복 행·중복 모수·불완전 의존 그래프를 거부 또는 미산정으로 반환한다', () => {
    const f = rate()
    expect(() => calculateSupportCharge({ ...f, lines: [...f.lines, f.lines[0]!] })).toThrow()
    expect(() =>
      calculateSupportCharge({ ...f, baseLineIds: [supportId(1), supportId(1)] }),
    ).toThrow()
    expect(
      calculateSupportCharge({
        ...f,
        lines: [{ ...f.lines[0]!, dependsOnLineIds: [supportId(77)] }],
      }).cost,
    ).toMatchObject({ status: 'unknown', reasonCode: 'SUPPORT_DEPENDENCY_MISSING' })
  })

  it('단일 DAG의 공유 의존은 순환이 아니며 여러 모수 순서가 결과를 바꾸지 않는다', () => {
    const f = rate()
    const lines = [
      { ...supportBaseLine(1, '1000'), dependsOnLineIds: [supportId(3)] },
      { ...supportBaseLine(2, '500'), dependsOnLineIds: [supportId(3)] },
      supportBaseLine(3, '25'),
    ]
    const input = { ...f, lines, baseLineIds: [supportId(1), supportId(2)] }
    expect(amount(input)).toBe('150')
    expect(canonicalJson(calculateSupportCharge(input))).toBe(
      canonicalJson(
        calculateSupportCharge({
          ...input,
          lines: [...lines].reverse(),
          baseLineIds: [...input.baseLineIds].reverse(),
        }),
      ),
    )
  })

  it('구간 곱을 먼저 반올림하지 않고 정확한 합산 뒤 소수12자리 half-even을 한 번 적용한다', () => {
    const f = supportFixture('0.000000000002')
    const policy = {
      ...f.policy,
      kind: 'graduated' as const,
      tiers: [
        { upTo: '0.000000000001', rate: '0.5' },
        { upTo: null, rate: '0.5' },
      ],
    }
    expect(amount({ ...f, policy })).toBe('0.000000000001')
    const tiny = rate('0.000000000001')
    expect(amount({ ...tiny, policy: { ...tiny.policy, kind: 'rate', rate: '0.5' } })).toBe('0')
    const odd = rate('0.000000000003')
    expect(amount({ ...odd, policy: { ...odd.policy, kind: 'rate', rate: '0.5' } })).toBe(
      '0.000000000002',
    )
  })

  it('독립 정수 식으로 graduated/volume 200개 표본의 금액을 검증한다', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100000 }), (base) => {
        // 기대값은 제품 Decimal/지원료 엔진을 호출하지 않는 1/100 USD 정수 식입니다.
        const gCents =
          BigInt(Math.min(base, 1000)) * 10n +
          BigInt(Math.min(Math.max(base - 1000, 0), 4000)) * 5n +
          BigInt(Math.max(base - 5000, 0)) * 2n
        const vCents = BigInt(base) * (base <= 1000 ? 10n : base <= 5000 ? 5n : 2n)
        const centsText = (cents: bigint) => {
          const fraction = String(cents % 100n)
            .padStart(2, '0')
            .replace(/0+$/, '')
          return String(cents / 100n) + (fraction ? '.' + fraction : '')
        }
        const f = supportFixture(String(base))
        expect(amount(f)).toBe(centsText(gCents))
        expect(amount({ ...f, policy: { ...f.policy, kind: 'volume' } })).toBe(centsText(vCents))
      }),
      { numRuns: 200, seed: 909 },
    )
  })
  it('크레딧은 명시 모수 합계에서 차감하고 근거 없는 음수 총 모수는 거부한다', () => {
    const f = rate()
    expect(
      amount({
        ...f,
        baseLineIds: [supportId(1), supportId(2)],
        lines: [supportBaseLine(1, '1000'), supportBaseLine(2, '-200')],
      }),
    ).toBe('80')
  })
  it('형식상 calculated인데 Money가 없으면 실제 0으로 바꾸지 않는다', () => {
    const f = rate()
    expect(() =>
      calculateSupportCharge({
        ...f,
        lines: [
          {
            ...f.lines[0]!,
            cost: { status: 'calculated' } as SupportChargeInput['lines'][number]['cost'],
          },
        ],
      }),
    ).toThrow()
  })
  it('깊은 의존 경로는 재귀 스택 없이 검사하고 행 상한을 넘으면 거부한다', () => {
    const f = rate()
    const lines = Array.from({ length: 10000 }, (_, index) => ({
      ...supportBaseLine(index + 10000, '1'),
      dependsOnLineIds: index < 9999 ? [supportId(index + 10001)] : [],
    }))
    expect(amount({ ...f, lines, baseLineIds: [lines[0]!.lineId] })).toBe('0.1')
    expect(() =>
      calculateSupportCharge({ ...f, lines: [...lines, supportBaseLine(30000, '1')] }),
    ).toThrow()
  })
})
