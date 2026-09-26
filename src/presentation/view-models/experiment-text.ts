import type { CostValueDto, MoneyDto, RatioDto } from '@/application/dtos/common'
import type {
  ExperimentApplicabilityDto,
  ExperimentImpactDto,
  ExperimentSkipDto,
} from '@/application/dtos/experiments-view'
import type { FieldIssue } from '@/application/errors'
import { COPY, QUALITY_TIER_LABELS } from '@/presentation/copy'
import { costStatusLabel, directionText, formatMoney, formatPercent } from './format'

// 비용 절감 실험 화면의 문장이다. 유스케이스가 반환한 코드와 경로를 화면 문구로만 바꾼다.

const copy = COPY.experiments

/** 실험 설정 경로의 마지막 항목(입력 칸 이름)이다. 예를 들어 'experiments.promptCaching.readShare'는 'readShare'다. */
export function fieldOf(path: string): string {
  return path.split('.').at(-1) ?? path
}

/** 입력할 값 문구다. 예를 들어 '입력할 값: 캐시 읽기 비중(%), 캐시 쓰기 비중(%)'이다. */
export function missingText(paths: readonly string[]): string {
  return copy.missing(paths.map((path) => copy.fields[fieldOf(path)] ?? path).join(', '))
}

/** 실험 설정의 입력 오류 문구다. 범위 오류는 입력 칸마다 허용 범위를 알린다. */
export function experimentIssueText(issue: FieldIssue): string {
  if (issue.code === 'OUT_OF_RANGE') {
    return copy.ranges[fieldOf(issue.path)] ?? issue.message
  }
  return copy.errors[issue.code] ?? issue.message
}

/**
 * 업무를 실험 범위로 고를 수 있는지다. 원래 요청에 적용할 수 있거나, 모델 구성 실험으로 나눈 요청에 적용할 수 있으면
 * 고를 수 있다.
 */
export function selectable(item: ExperimentApplicabilityDto): boolean {
  return item.skip === undefined || item.routedOnly === true
}

/** 실험을 적용하지 않은 사유다. 하위 대안이 충족하지 않는 조건이 있으면 함께 표시한다. */
export function skipReasonText(skip: ExperimentSkipDto): string {
  const reason = copy.skipReasons[skip.reason] ?? skip.reason
  if (skip.violations.length === 0) {
    return reason
  }
  const conditions = skip.violations.map((code) => copy.violations[code] ?? code)
  return `${reason}(${conditions.join(', ')})`
}

/** 실험이 비용 외에 영향을 주는 조건의 문장이다. */
export function impactText(
  impact: ExperimentImpactDto,
  workloadName: (workloadId: string) => string,
  optionName: (optionId: string) => string,
): string {
  const tier = (value: string) => QUALITY_TIER_LABELS[value] ?? value
  switch (impact.code) {
    case 'QUALITY_TIER_BELOW_REQUIRED':
      return copy.impacts.qualityTier(
        workloadName(impact.workloadId),
        formatPercent(impact.share),
        tier(impact.required),
        tier(impact.offered),
      )
    case 'RESPONSE_SPEED_UNCONFIRMED':
      return copy.impacts.responseSpeed(workloadName(impact.workloadId))
    case 'COMMITMENT_MONTHS':
      return Number(impact.months) === 0
        ? copy.impacts.noCommitment(optionName(impact.optionId))
        : copy.impacts.commitment(optionName(impact.optionId), impact.months)
    case 'UTILIZATION_INCREASED':
      return copy.impacts.utilization(formatPercent(impact.from), formatPercent(impact.to))
    case 'HEADROOM_REDUCED':
      return copy.impacts.headroom(optionName(impact.optionId), impact.from, impact.to)
  }
}

/** 기준 시나리오 대비 변화율 문구다. 0이면 '변화 없음'이고, 그 외에는 '4.31% 낮음'처럼 증감 방향을 표시한다. */
export function rateText(ratio: RatioDto): string {
  return ratio.status === 'calculated' && Number(ratio.value) === 0
    ? copy.chart.same
    : directionText(ratio)
}

/** 차이 금액의 부호를 바꾼 절감액이다. 환산한 금액은 환산 전 금액의 부호도 바꾼다. */
export function savingsOf(money: MoneyDto): MoneyDto {
  const negate = (amount: string) =>
    amount.startsWith('-') ? amount.slice(1) : Number(amount) === 0 ? amount : `-${amount}`
  return {
    amount: negate(money.amount),
    currency: money.currency,
    ...(money.original === undefined ? {} : { original: savingsOf(money.original) }),
  }
}

/**
 * 문장 안에 넣는 차이 문구다. 차이가 0이면 '변화 없음' 대신 금액($0)을 표기해 문장이 자연스럽게 이어지게 한다.
 * 산정하지 못했거나 차이가 0이 아니면 effectText와 같다.
 */
export function effectAmountText(difference: CostValueDto): string {
  return difference.status === 'calculated' && Number(difference.value.amount) === 0
    ? formatMoney(difference.value)
    : effectText(difference)
}

/**
 * 기준 대비 차이의 효과 문구다. 절감은 '$1.53K 절감', 증가는 '$945K 증가'로 표기하고, 음수 절감액으로 표기하지 않는다.
 * 산정하지 못했으면 상태를 표시한다.
 */
export function effectText(difference: CostValueDto): string {
  const copy = COPY.experiments.chart
  if (difference.status !== 'calculated') {
    return costStatusLabel(difference.status)
  }
  const amount = Number(difference.value.amount)
  if (amount === 0) {
    return copy.same
  }
  return amount < 0
    ? copy.lower(formatMoney(savingsOf(difference.value)))
    : copy.higher(formatMoney(difference.value))
}
