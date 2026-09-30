import type {
  HardwareComparisonViewDto,
  HardwareRowDto,
} from '@/application/dtos/hardware-comparison-view'
import { COPY } from '@/presentation/copy'
import { formatMoneyFull } from './format'

/**
 * 하드웨어 비교 화면의 행을 측정 곡선 하드웨어와 추정 처리량 하드웨어로 나눈다. 추정 처리량 하드웨어는 측정 근거가
 * 없으므로, 측정 하드웨어의 월 비용 순위에 넣지 않는다.
 */
export function splitHardwareRows(rows: readonly HardwareRowDto[]): {
  readonly measured: readonly HardwareRowDto[]
  readonly estimated: readonly HardwareRowDto[]
} {
  return {
    measured: rows.filter(({ measurement }) => measurement === 'curve'),
    estimated: rows.filter(({ measurement }) => measurement === 'estimate'),
  }
}

/**
 * 같은 등급 API와 월 비용이 가장 낮은 측정 하드웨어를 비교한 결론 문장이다. 비교 대상의 월 비용을 모두 산정한 경우에만
 * 반환한다. 금액 차이는 화면 표시용이므로 숫자로 계산한다.
 */
export function hardwareConclusionOf(view: HardwareComparisonViewDto): string | undefined {
  const copy = COPY.hardwarePage.conclusion
  const api = view.apiBaseline
  if (api === undefined || api.cost.status !== 'calculated') {
    return undefined
  }
  const cheapest = splitHardwareRows(view.hardware)
    .measured.flatMap((row) =>
      row.operating.status === 'calculated' && row.operating.monthlyTotal !== undefined
        ? [{ name: row.name, total: row.operating.monthlyTotal }]
        : [],
    )
    .toSorted((left, right) => Number(left.total.amount) - Number(right.total.amount))
    .at(0)
  if (cheapest === undefined) {
    return undefined
  }
  const apiAmount = Number(api.cost.value.amount)
  const hardwareAmount = Number(cheapest.total.amount)
  const difference = formatMoneyFull({
    amount: String(Math.abs(apiAmount - hardwareAmount)),
    currency: cheapest.total.currency,
  })
  if (apiAmount === hardwareAmount) {
    return copy.same(cheapest.name, api.name)
  }
  return apiAmount < hardwareAmount
    ? copy.apiLower(api.name, cheapest.name, difference)
    : copy.hardwareLower(cheapest.name, api.name, difference)
}
