import type { TippingPointDto } from '@/application/dtos/decision-summary'
import { COPY } from '@/presentation/copy'
import { costStatusLabel, formatMoney, formatTokens, reasonText } from './format'

/** 자체 운영 전환 기준의 표시 문장이다. headline은 기준 처리량이나 전환 조건이 없다는 요약이다. */
export interface TippingPointText {
  readonly headline: string
  readonly details: readonly string[]
}

/**
 * 자체 운영의 월 비용이 API보다 낮아지는 GPU 처리량과 현재 처리량 가정을 문장으로 만든다. 요약 화면의 카드와 보고서가
 * 같은 문장을 사용한다.
 */
export function tippingPointText(
  tippingPoint: TippingPointDto,
  optionName: (optionId: string) => string,
  periodLabel: (periodId: string) => string,
): TippingPointText {
  const { result, throughput } = tippingPoint
  const current = COPY.tipping.current(
    formatTokens(throughput.tokensPerGpuPerMonth),
    COPY.tipping.sources[throughput.source] ?? throughput.source,
  )
  if (result.status === 'found') {
    const threshold = formatTokens(result.tokensPerGpuPerMonth)
    return {
      headline: COPY.tipping.value(threshold),
      details: [
        COPY.tipping.found(
          threshold,
          periodLabel(tippingPoint.periodId),
          formatTokens(tippingPoint.monthlyTokens),
          optionName(tippingPoint.selfHostOptionId),
          optionName(tippingPoint.apiOptionId),
        ),
        current,
        ...(throughput.curve === undefined ? [] : [COPY.crossoverText.curveScaled]),
      ],
    }
  }
  return {
    headline: COPY.tipping.noneTitle,
    details: [notFoundText(result, tippingPoint.operatingCostPerMonth), current],
  }
}

function notFoundText(
  result: Exclude<TippingPointDto['result'], { readonly status: 'found' }>,
  operatingCostPerMonth: TippingPointDto['operatingCostPerMonth'],
): string {
  if (result.status === 'unknown') {
    return COPY.tipping.unknown(reasonText(result))
  }
  switch (result.reasonCode) {
    case 'FIXED_COST_EXCEEDS':
      return COPY.tipping.FIXED_COST_EXCEEDS(
        operatingCostPerMonth.status === 'calculated'
          ? formatMoney(operatingCostPerMonth.value)
          : costStatusLabel(operatingCostPerMonth.status),
      )
    case 'MIN_CAPACITY_COST_EXCEEDS':
      return COPY.tipping.MIN_CAPACITY_COST_EXCEEDS
    default:
      return COPY.tipping.NOT_FOUND_IN_RANGE
  }
}
