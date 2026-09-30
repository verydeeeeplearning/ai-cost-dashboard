import type { CrossoverViewDto } from '@/application/dtos/crossover-view'
import type { SearchResultDto } from '@/application/dtos/decision-summary'
import { ASSUMPTION_VALUE_LABELS, COPY, REASON_LABELS } from '@/presentation/copy'
import { compactNumber, formatMoney, formatTokens, tierLabel } from './format'

/** 전환 지점 화면의 비교 결과 문장이다. 계산 결과를 규칙 템플릿에 넣어 만들고 LLM을 사용하지 않는다. */
export interface CrossoverStatement {
  readonly heading: string
  readonly headline: string
  /** API 대안마다 전환 지점 문장 하나다. */
  readonly crossovers: readonly string[]
  readonly threshold: string
  readonly note: string
}

/** 전환 지점 화면이 문장을 만들 때 필요한 대안 정보다. */
export interface CrossoverContext {
  /**
   * 자체 운영 대안이 업무별 측정 곡선을 사용하는 하드웨어 대안이면, true다. 측정 곡선의 처리량을 산정하지 못하면,
   * 결과에 측정 처리량이 없으므로, 화면이 대안 정보로 알려 준다.
   */
  readonly measuredSelfHost?: boolean
}

export function crossoverStatement(
  view: CrossoverViewDto,
  optionName: (optionId: string) => string,
  context: CrossoverContext = {},
): CrossoverStatement {
  const usage = formatTokens(view.monthlyTokens)
  const selfHost = optionName(view.selfHostOptionId)
  return {
    heading: COPY.crossoverText.heading(usage, tierLabel(view.tier)),
    headline: headlineOf(view, usage, optionName),
    crossovers: view.crossovers.map(({ apiOptionId, result }) =>
      crossoverText(view, result, selfHost, optionName(apiOptionId)),
    ),
    threshold: thresholdText(
      view,
      selfHost,
      optionName,
      view.measured !== undefined || context.measuredSelfHost === true,
    ),
    note: COPY.crossoverText.note,
  }
}

function headlineOf(
  view: CrossoverViewDto,
  usage: string,
  optionName: (optionId: string) => string,
): string {
  const { ranked, gapToRunnerUp } = view.ranking
  const [first, second] = ranked
  if (first === undefined) {
    return COPY.crossoverText.none(usage)
  }
  if (second === undefined) {
    return COPY.crossoverText.only(usage, optionName(first.optionId))
  }
  if (second.rank === first.rank) {
    const tied = ranked.filter(({ rank }) => rank === first.rank)
    return COPY.crossoverText.tie(
      usage,
      tied.map(({ optionId }) => optionName(optionId)).join(', '),
    )
  }
  const lowest = COPY.crossoverText.lowest(usage, optionName(first.optionId))
  return gapToRunnerUp === undefined
    ? lowest
    : `${lowest} ${COPY.crossoverText.gap(optionName(second.optionId), formatMoney(gapToRunnerUp))}`
}

function crossoverText(
  view: CrossoverViewDto,
  result: CrossoverViewDto['crossovers'][number]['result'],
  selfHost: string,
  api: string,
): string {
  if (result.status === 'unknown') {
    return COPY.crossoverText.crossoverUnknown(selfHost, api, reasonOf(result))
  }
  if (result.status === 'not_found') {
    return COPY.crossoverText.crossoverNone(
      compactNumber(view.range.minMonthlyTokens),
      formatTokens(view.range.maxMonthlyTokens),
      selfHost,
      api,
    )
  }
  const tokens = formatTokens(result.monthlyTokens)
  return result.monthlyTokens === view.range.minMonthlyTokens
    ? COPY.crossoverText.crossoverAtStart(tokens, selfHost, api)
    : COPY.crossoverText.crossoverFound(tokens, selfHost, api)
}

function thresholdText(
  view: CrossoverViewDto,
  selfHost: string,
  optionName: (optionId: string) => string,
  measuredSelfHost: boolean,
): string {
  const { apiOptionId, result } = view.threshold
  const api = optionName(apiOptionId)
  if (result.status === 'unknown') {
    return COPY.crossoverText.thresholdUnknown(reasonOf(result))
  }
  if (result.status === 'not_found') {
    return notFoundText(view, result.reasonCode, selfHost, api)
  }
  const threshold = formatTokens(result.tokensPerGpuPerMonth)
  if (measuredSelfHost) {
    return measuredThresholdText(view, selfHost, api, threshold)
  }
  const current = formatTokens(view.throughput.tokensPerGpuPerMonth)
  const source = ASSUMPTION_VALUE_LABELS[view.throughput.source] ?? view.throughput.source
  const text = selfHostWithin(view, apiOptionId)
    ? COPY.crossoverText.thresholdMet(current, source, selfHost, api, threshold)
    : COPY.crossoverText.thresholdNeeded(selfHost, api, threshold, current, source)
  // 임계값 탐색은 곡선의 모든 측정점에 같은 배수를 적용하므로, 곡선이 있으면 그 가정을 함께 알린다.
  return view.throughput.curve === undefined ? text : `${text} ${COPY.crossoverText.curveScaled}`
}

/**
 * 하드웨어 대안의 처리량 임계값 문장이다. 현재 처리량은 공통 처리량 가정이 아니라 업무별 측정 곡선의 처리량(토큰 가중
 * 조화 평균)이고, 근사값이면, 함께 알린다. 측정 곡선의 처리량을 산정하지 못했으면, 산정하지 못한 사실을 알린다.
 */
function measuredThresholdText(
  view: CrossoverViewDto,
  selfHost: string,
  api: string,
  threshold: string,
): string {
  const { measured } = view
  const copy = COPY.crossoverText
  if (measured === undefined) {
    return copy.measuredThresholdUnknown(selfHost, api, threshold)
  }
  const current = formatTokens(measured.tokensPerGpuPerMonth)
  const source = measured.approximated ? copy.measuredApproximated : copy.measuredCurve
  return selfHostWithin(view, view.threshold.apiOptionId)
    ? copy.measuredThresholdMet(current, source, selfHost, api, threshold)
    : copy.measuredThresholdNeeded(selfHost, api, threshold, current, source)
}

function notFoundText(
  view: CrossoverViewDto,
  reasonCode: string,
  selfHost: string,
  api: string,
): string {
  if (reasonCode === 'MIN_CAPACITY_COST_EXCEEDS') {
    return COPY.crossoverText.minCapacityCostExceeds(selfHost, api)
  }
  if (reasonCode === 'FIXED_COST_EXCEEDS') {
    const operating = view.operatingCostPerMonth
    const apiCost = view.costsAtUsage.find(
      ({ optionId }) => optionId === view.threshold.apiOptionId,
    )
    return COPY.crossoverText.fixedCostExceeds(
      operating.status === 'calculated' ? formatMoney(operating.value) : '',
      api,
      apiCost?.cost.status === 'calculated' ? formatMoney(apiCost.cost.value) : '',
      selfHost,
    )
  }
  return COPY.crossoverText.notFoundInRange(selfHost, api)
}

/** 선택 사용량에서 자체 운영의 월 비용 순위가 비교 API 대안보다 낮거나 같은지 확인한다. 순위는 유스케이스가 정한다. */
function selfHostWithin(view: CrossoverViewDto, apiOptionId: string): boolean {
  const rankOf = (optionId: string) =>
    view.ranking.ranked.find((item) => item.optionId === optionId)?.rank
  const selfHostRank = rankOf(view.selfHostOptionId)
  const apiRank = rankOf(apiOptionId)
  return selfHostRank !== undefined && apiRank !== undefined && selfHostRank <= apiRank
}

function reasonOf(result: Extract<SearchResultDto<never>, { status: 'unknown' }>): string {
  return REASON_LABELS[result.reasonCode] ?? result.reasonCode
}
