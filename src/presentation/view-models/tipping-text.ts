import type { HardwareTippingPointDto, TippingPointDto } from '@/application/dtos/decision-summary'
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

/** 하드웨어 대안 1개의 전환 조건 표시 문장이다. status는 충족 여부의 표시 문구다. */
export interface HardwareTippingText {
  readonly name: string
  readonly status: string
  readonly details: readonly string[]
}

/**
 * 하드웨어 대안의 측정 곡선 기준 월 비용과 API 월 비용의 비교, 측정 곡선의 처리량과 전환 기준 처리량을 문장으로
 * 만든다. 측정 곡선의 처리량은 공통 처리량 가정이 아니므로, 공통 전환 기준(tippingPointText)과 따로 표시한다.
 */
export function hardwareTippingText(
  item: HardwareTippingPointDto,
  optionName: (optionId: string) => string,
  periodLabel: (periodId: string) => string,
): HardwareTippingText {
  const copy = COPY.tipping.hardware
  const measured =
    item.measured === undefined
      ? copy.measuredUnknown
      : copy.measured(formatTokens(item.measured.tokensPerGpuPerMonth), item.measured.approximated)
  const threshold =
    item.result.status === 'found'
      ? copy.threshold(formatTokens(item.result.tokensPerGpuPerMonth))
      : notFoundText(item.result, item.operatingCostPerMonth)
  return {
    name: optionName(item.optionId),
    status: copy.statuses[item.status],
    details: [comparisonText(item, optionName, periodLabel), `${measured} ${threshold}`],
  }
}

/** 사용량 지점에서 측정 곡선 기준 월 비용과 API 월 비용을 비교한 문장이다. 산정하지 못한 비용이 있으면, 사유를 알린다. */
function comparisonText(
  item: HardwareTippingPointDto,
  optionName: (optionId: string) => string,
  periodLabel: (periodId: string) => string,
): string {
  const copy = COPY.tipping.hardware
  const api = optionName(item.apiOptionId)
  const { selfHostCost, apiCost } = item
  if (selfHostCost.status !== 'calculated') {
    return copy.selfHostUnknown(reasonText(selfHostCost))
  }
  if (apiCost.status !== 'calculated') {
    return copy.apiUnknown(api, reasonText(apiCost))
  }
  const compare = item.status === 'met' ? copy.met : copy.notMet
  return compare(
    periodLabel(item.periodId),
    formatTokens(item.monthlyTokens),
    formatMoney(selfHostCost.value),
    api,
    formatMoney(apiCost.value),
  )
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
