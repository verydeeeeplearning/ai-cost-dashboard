import { InvalidInputError } from '@/domain/errors/domain-error'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { assertEnterpriseUuid, parseEnterpriseDecimal } from './context'
import { addRational, decimalRational, rational, type Rational } from './discount-factor'

/** 배부는 지급·예약·종료에 따른 회피 비용과 별개입니다. 반올림 최소 단위는 호출자가 명시합니다. */
export function allocateResourceCost(
  total: Money,
  recipients: readonly { readonly id: string; readonly weight: string }[],
  policy: { readonly kind: 'fixed_ratio' | 'weighted'; readonly minorUnit: string },
) {
  const unit = parseEnterpriseDecimal(policy.minorUnit, 'minorUnit')
  if (!unit.isPositive())
    throw new InvalidInputError('minorUnit', '배부 최소 단위는 양수여야 한다.')
  const amount = decimalRational(total.amount),
    step = decimalRational(unit)
  const numerator = amount.numerator * step.denominator,
    denominator = amount.denominator * step.numerator
  if (numerator % denominator !== 0n)
    throw new InvalidInputError('total', '원천 금액은 배부 최소 단위에 맞아야 한다.')
  const signedUnits = numerator / denominator,
    magnitude = signedUnits < 0n ? -signedUnits : signedUnits
  const ids = new Set<string>()
  const weights = recipients.map((recipient) => {
    assertEnterpriseUuid(recipient.id, 'recipient.id')
    if (ids.has(recipient.id.toLowerCase()))
      throw new InvalidInputError('recipient.id', '같은 소비 대상에 두 번 배부할 수 없다.')
    ids.add(recipient.id.toLowerCase())
    const value = parseEnterpriseDecimal(recipient.weight, 'weight')
    if (value.isNegative())
      throw new InvalidInputError('weight', '배부 가중치는 0 이상이어야 한다.')
    return { id: recipient.id.toLowerCase(), weight: decimalRational(value) }
  })
  const sum = weights.reduce((value, row) => addRational(value, row.weight), rational(0n))
  if (policy.kind === 'fixed_ratio' && sum.numerator > sum.denominator)
    throw new InvalidInputError('weight', '고정 배부 비율의 합은 1 이하여야 한다.')
  if (!['fixed_ratio', 'weighted'].includes(policy.kind))
    throw new InvalidInputError('policy', '명시한 배부 정책이 필요하다.')
  const shares = weights.map((row) => ({
    id: row.id,
    share:
      policy.kind === 'fixed_ratio'
        ? row.weight
        : sum.numerator === 0n
          ? rational(0n)
          : rational(
              row.weight.numerator * sum.denominator,
              row.weight.denominator * sum.numerator,
            ),
  }))
  const allocatedShare = shares.reduce((value, row) => addRational(value, row.share), rational(0n))
  const remainder: Rational = rational(
    allocatedShare.denominator - allocatedShare.numerator,
    allocatedShare.denominator,
  )
  const quotas = [...shares, { id: '~unallocated', share: remainder }].map((row) => {
    const exact = magnitude * row.share.numerator
    return {
      id: row.id,
      units: exact / row.share.denominator,
      remainder: rational(exact % row.share.denominator, row.share.denominator),
    }
  })
  let remaining = magnitude - quotas.reduce((sum, row) => sum + row.units, 0n)
  const ranked = quotas.toSorted((a, b) => {
    const comparison =
      a.remainder.numerator * b.remainder.denominator -
      b.remainder.numerator * a.remainder.denominator
    return comparison > 0n ? -1 : comparison < 0n ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
  for (const row of ranked) {
    if (remaining === 0n) break
    row.units++
    remaining--
  }
  const money = (units: bigint) =>
    Money.of(Decimal.fromInteger(signedUnits < 0n ? -units : units).times(unit), total.currency)
  const allocations = quotas
    .filter((row) => row.id !== '~unallocated')
    .toSorted((a, b) => (a.id < b.id ? -1 : 1))
    .map((row) => ({ id: row.id, amount: money(row.units) }))
  const unallocated = money(quotas.find((row) => row.id === '~unallocated')!.units)
  return { total, allocations, unallocated, policy }
}
