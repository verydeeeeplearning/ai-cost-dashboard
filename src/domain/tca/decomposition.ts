import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  decimalRational,
  multiplyRational,
  rational,
  roundRational12,
  type Rational,
} from '@/domain/enterprise/discount-factor'
import {
  calculatedCost,
  notApplicableCost,
  type CostValue,
} from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'
import { type CostBoundaryRevision } from './cost-boundary-revision'
import { knownLineAmount, type CostLineRevision } from './cost-line'
import { type costInclusionGraph } from './inclusion-graph'
import {
  grossRecognitionCumulative,
  recognizeGrossCostLine,
  recognizeCostLine,
} from './recognition'

const scale = 10n ** 12n
type Anchors = { readonly before: Rational; readonly after: Rational }

function sameMetadata(parent: CostLineRevision, child: CostLineRevision): boolean {
  const a = parent.fx,
    b = child.fx
  const sameFx =
    a === null
      ? b === null
      : b !== null &&
        a.revisionId.toLowerCase() === b.revisionId.toLowerCase() &&
        a.fromCurrency === b.fromCurrency &&
        a.toCurrency === b.toCurrency &&
        decimalRational(a.rate).numerator * decimalRational(b.rate).denominator ===
          decimalRational(b.rate).numerator * decimalRational(a.rate).denominator
  return (
    sameFx &&
    parent.recognitionPolicy === child.recognitionPolicy &&
    parent.servicePeriod.timeZone === child.servicePeriod.timeZone &&
    Date.parse(parent.servicePeriod.start) === Date.parse(child.servicePeriod.start) &&
    Date.parse(parent.servicePeriod.end) === Date.parse(child.servicePeriod.end) &&
    (parent.cashDate === null
      ? child.cashDate === null
      : child.cashDate !== null && Date.parse(parent.cashDate) === Date.parse(child.cashDate))
  )
}

function validateGross(parent: CostLineRevision, children: readonly CostLineRevision[]): boolean {
  if (parent.inclusion === 'excluded' || parent.inclusion === 'included_in_other')
    throw new InvalidInputError(
      'allocation_decomposition',
      '제외 행과 설명 행을 금액 분해의 부모로 채택할 수 없다.',
    )
  let currency = knownLineAmount(parent.originalAmount)?.currency
  let sum: Money | undefined
  for (const child of children) {
    if (!sameMetadata(parent, child))
      throw new InvalidInputError(
        'allocation_decomposition',
        '분해의 원통화·환산·기간·현금일·인식 정책은 부모와 같아야 한다.',
      )
    const known = knownLineAmount(child.originalAmount)
    if (known !== undefined) {
      currency ??= known.currency
      if (known.currency !== currency)
        throw new InvalidInputError(
          'allocation_decomposition',
          '분해 전 원금은 같은 원통화로 검증해야 한다.',
        )
      sum = sum === undefined ? known : sum.plus(known)
    }
  }
  const complete =
    parent.originalAmount.status !== 'unknown' &&
    children.every((child) => child.originalAmount.status !== 'unknown')
  const original = knownLineAmount(parent.originalAmount)
  if (
    complete &&
    (original === undefined
      ? sum !== undefined && !sum.isZero()
      : !original.equals(sum ?? Money.zero(original.currency)))
  )
    throw new InvalidInputError(
      'allocation_decomposition',
      '분해한 자식 원금 합계는 부모 원금과 같아야 한다.',
    )
  if (!complete && parent.originalAmount.status === 'calculated' && sum !== undefined) {
    const nonnegative = children.every((child) => ['charge', 'tax'].includes(child.chargeType))
    const nonpositive = children.every((child) => ['refund', 'credit'].includes(child.chargeType))
    if (
      (nonnegative && sum.compare(parent.originalAmount.value) > 0) ||
      (nonpositive && sum.compare(parent.originalAmount.value) < 0)
    )
      throw new InvalidInputError(
        'allocation_decomposition',
        '확인된 부분 원금만으로도 부모 원금의 보존 범위를 넘는다.',
      )
  }
  return complete
}

/** 음수도 수학적 floor를 사용한다. 동률 잔액은 고정 행 ID 순서로 배정한다. */
function apportion(
  target: Rational,
  ideals: readonly { readonly id: string; readonly value: Rational }[],
): Map<string, Rational> {
  const rounded = decimalRational(roundRational12(target))
  const targetUnits = (rounded.numerator * scale) / rounded.denominator
  const portions = ideals.map(({ id, value }) => {
    const scaled = multiplyRational(value, rational(scale))
    let floor = scaled.numerator / scaled.denominator
    if (scaled.numerator < 0n && scaled.numerator % scaled.denominator !== 0n) floor--
    return {
      id,
      units: floor,
      remainder: rational(scaled.numerator - floor * scaled.denominator, scaled.denominator),
    }
  })
  const residual = targetUnits - portions.reduce((sum, item) => sum + item.units, 0n)
  if (residual < 0n || residual > BigInt(portions.length))
    throw new InvalidInputError(
      'allocation_decomposition',
      '누적 원금 배분의 최소 단위 보존에 실패했다.',
    )
  portions.sort((a, b) => {
    const difference =
      a.remainder.numerator * b.remainder.denominator -
      b.remainder.numerator * a.remainder.denominator
    return difference === 0n ? a.id.localeCompare(b.id) : difference > 0n ? -1 : 1
  })
  for (let index = 0; index < Number(residual); index++) portions[index]!.units++
  return new Map(portions.map((portion) => [portion.id, rational(portion.units, scale)]))
}

/**
 * 같은 원통화·환산·기간·현금일·인식 정책의 분해만 지원한다. 소수 12자리의
 * 누적 시작액과 종료액을 각각 최대 잔여 방식으로 나눈 뒤 차액을 기간 원가로 삼는다.
 * 중첩 분해는 상위에서 배정한 누적액을 이어받으므로 월 합계와 기간 합계를 보존한다.
 *
 * 미확인 금액은 부모-형제 차액으로 추정하지 않는다. 보존을 확인할 수 없는 분해는
 * 알려진 자식 부분합과 미산정 사유를 유지하며, 부모 부분합을 다시 더하지 않는다.
 * 양수 비용만 있거나 음수 환불만 있으면 확인된 부분합의 보존 범위 초과를 거부한다.
 * 부호가 섞인 미확인 분해의 잔여 금액은 확정할 수 없으므로 전체 합계는 미산정이다.
 */
export function recognizeDecompositions(
  boundary: CostBoundaryRevision,
  graph: ReturnType<typeof costInclusionGraph>,
) {
  const gross = new Map<string, CostValue>()
  const anchors = new Map<string, Anchors>()
  const missingFields: string[] = []
  const includedCategories = new Set(
    boundary.categoryScope
      .filter((category) => category.status === 'included')
      .map((category) => category.categoryId),
  )
  for (const line of graph.ordered) {
    const key = line.entityId.toLowerCase()
    const children = graph.decomposition.get(key)
    if (!gross.has(key))
      gross.set(
        key,
        children !== undefined || line.inclusion === 'allocation_decomposition'
          ? recognizeGrossCostLine(line, boundary)
          : includedCategories.has(line.categoryId)
            ? recognizeCostLine(line, boundary)
            : notApplicableCost('CATEGORY_EXCLUDED'),
      )
    if (children === undefined) continue
    if (line.inclusion === 'unresolved') missingFields.push(`inclusion.${key}`)
    if (!validateGross(line, children)) {
      missingFields.push(`decomposition.${key}`)
      continue
    }
    const cumulative = anchors.get(key) ?? grossRecognitionCumulative(line, boundary)
    if (cumulative === null || line.originalAmount.status !== 'calculated') continue
    const parentAmount = decimalRational(line.originalAmount.value.amount)
    const ideals = (position: 'before' | 'after') =>
      children.map((child) => {
        const amount = knownLineAmount(child.originalAmount)
        let value = rational(0n)
        if (amount !== undefined) {
          value =
            parentAmount.numerator === 0n
              ? grossRecognitionCumulative(child, boundary)![position]
              : multiplyRational(
                  cumulative[position],
                  multiplyRational(
                    decimalRational(amount.amount),
                    rational(parentAmount.denominator, parentAmount.numerator),
                  ),
                )
        }
        return { id: child.entityId.toLowerCase(), value }
      })
    const before = apportion(cumulative.before, ideals('before')),
      after = apportion(cumulative.after, ideals('after'))
    for (const child of children) {
      const childKey = child.entityId.toLowerCase()
      const allocated = { before: before.get(childKey)!, after: after.get(childKey)! }
      anchors.set(childKey, allocated)
      const standalone = recognizeGrossCostLine(child, boundary)
      gross.set(
        childKey,
        standalone.status === 'calculated'
          ? calculatedCost(
              Money.of(
                roundRational12(allocated.after).minus(roundRational12(allocated.before)),
                boundary.reportingCurrency,
              ),
            )
          : standalone,
      )
    }
  }
  return { gross, missingFields }
}
