import { requireBetween, requirePositive } from '@/domain/shared/input-guards'
import { Decimal } from '@/domain/value-objects/decimal'
import { createEvidence, evidenceInput, type Evidence } from '@/domain/value-objects/evidence'
import { HOURS_PER_MONTH, SECONDS_PER_HOUR } from '@/domain/value-objects/units'
import { ASSUMPTION_CODES, FORMULA_IDS } from './formula-ids'

export interface MonthlyThroughputInput {
  /** GPU 1개가 처리하는 초당 토큰이다. 측정 도구가 보고하는 최대 부하의 처리량이다. */
  readonly tokensPerSecondPerGpu: Decimal
  /** 월 평균 가동률이다. 0보다 크고 1 이하다. */
  readonly utilization: Decimal
  readonly utilizationSourceRef?: string
}

export interface MonthlyThroughput {
  readonly tokensPerGpuPerMonth: Decimal
  readonly evidence: Evidence
}

/**
 * GPU당 월 처리량 = 초당 토큰 × 3,600초 × 월 730시간 × 가동률이다. 측정값은 최대 부하의 처리량이므로
 * 가동률로 월 평균 처리량을 구한다. 처리량을 크게 잡지 않도록 1토큰 미만은 버린다.
 */
export function monthlyThroughputOf(input: MonthlyThroughputInput): MonthlyThroughput {
  const { tokensPerSecondPerGpu, utilization, utilizationSourceRef } = input
  requirePositive(tokensPerSecondPerGpu, 'tokensPerSecondPerGpu')
  requirePositive(utilization, 'utilization')
  requireBetween(utilization, Decimal.ZERO, Decimal.ONE, 'utilization')
  const result: MonthlyThroughput = {
    tokensPerGpuPerMonth: tokensPerSecondPerGpu
      .times(SECONDS_PER_HOUR)
      .times(HOURS_PER_MONTH)
      .times(utilization)
      .floor(),
    evidence: createEvidence(
      FORMULA_IDS.monthlyThroughput,
      [
        evidenceInput('tokensPerSecondPerGpu', tokensPerSecondPerGpu, 'tokens/s'),
        evidenceInput('utilization', utilization, 'ratio', utilizationSourceRef),
      ],
      [
        { code: ASSUMPTION_CODES.secondsPerHour, value: SECONDS_PER_HOUR.toString() },
        { code: ASSUMPTION_CODES.hoursPerMonth, value: HOURS_PER_MONTH.toString() },
      ],
    ),
  }
  return Object.freeze(result)
}
