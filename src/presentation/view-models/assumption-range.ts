import type { MoneyDto } from '@/application/dtos/common'
import type { AssumptionDto } from '@/application/dtos/decision-summary'
import { COPY } from '@/presentation/copy'
import { formatMoney } from './format'

/** 확인이 필요한 가정을 바꿨을 때 선택 조합 누적 금액이 움직이는 범위다. */
export interface AssumptionRange {
  readonly low: MoneyDto
  readonly high: MoneyDto
}

/**
 * 모든 가정의 낮음, 기준, 높음 누적 금액 중 가장 작은 값과 가장 큰 값을 반환한다. 산정하지 못한 금액은 제외하고,
 * 산정한 금액이 없거나 통화가 섞이면 범위를 반환하지 않는다. 금액 비교는 화면 표시용이므로 숫자로 변환해 비교한다.
 */
export function assumptionRangeOf(
  assumptions: readonly AssumptionDto[],
): AssumptionRange | undefined {
  const totals = assumptions
    .flatMap((assumption) => [assumption.low.total, assumption.base.total, assumption.high.total])
    .flatMap((total) => (total.status === 'calculated' ? [total.value] : []))
  const [first] = totals
  if (first === undefined || totals.some((money) => money.currency !== first.currency)) {
    return undefined
  }
  const sorted = [...totals].sort((a, b) => Number(a.amount) - Number(b.amount))
  return { low: sorted[0] ?? first, high: sorted.at(-1) ?? first }
}

/** 낮은 값과 높은 값의 차이(변화 폭)가 가장 큰 가정의 이름이다. */
export function widestAssumptionOf(assumptions: readonly AssumptionDto[]): string | undefined {
  let widest: { readonly label: string; readonly swing: number } | undefined
  for (const assumption of assumptions) {
    if (assumption.swing.status !== 'calculated') continue
    const swing = Number(assumption.swing.value.amount)
    if (widest === undefined || swing > widest.swing) widest = { label: assumption.label, swing }
  }
  return widest?.label
}

/**
 * 결론과 발표 보기에 표시하는 불확실성 문장이다. 가정 범위와 범위를 가장 크게 바꾸는 가정을 함께 적는다. 범위를
 * 계산하지 못하면 문장을 만들지 않는다.
 */
export function uncertaintyNoteOf(assumptions: readonly AssumptionDto[]): string | undefined {
  const range = assumptionRangeOf(assumptions)
  if (range === undefined) return undefined
  return COPY.kpi.uncertainty(
    formatMoney(range.low),
    formatMoney(range.high),
    widestAssumptionOf(assumptions),
  )
}
