import { assertEnterpriseTimestamp } from './context'
import { InvalidInputError } from '@/domain/errors/domain-error'

/** adapter가 실제 저장된 권리·상태·보존 이력을 검증한 구간입니다. 조회 시각은 근거가 아닙니다. */
export interface DecisionMonitorEligibilityInterval {
  readonly from: string
  readonly until: string
  readonly eligible: boolean
  readonly evidenceRevisionIds: readonly string[]
}
export type DecisionMonitorContinuity =
  | { readonly continuous: true; readonly reasonCode: null }
  | {
      readonly continuous: false
      readonly reasonCode: 'SOURCE_ELIGIBILITY_INTERRUPTED' | 'SOURCE_CONTINUITY_UNVERIFIED'
    }

/** 정상 sample의 산술은 변경하지 않고 정상 유지 시간의 근거만 확인합니다. */
export function assessDecisionMonitorContinuity(
  normalSince: string,
  observedAt: string,
  intervals: readonly DecisionMonitorEligibilityInterval[],
): DecisionMonitorContinuity {
  assertEnterpriseTimestamp(normalSince, 'normalSince')
  assertEnterpriseTimestamp(observedAt, 'observedAt')
  const start = Date.parse(normalSince),
    end = Date.parse(observedAt)
  if (end < start) throw new InvalidInputError('observedAt', '정상 유지 시작보다 빠릅니다.')
  const parsed = intervals.map((interval) => {
    assertEnterpriseTimestamp(interval.from, 'from')
    assertEnterpriseTimestamp(interval.until, 'until')
    const from = Date.parse(interval.from),
      until = Date.parse(interval.until)
    if (until < from) throw new InvalidInputError('until', '근거 구간의 끝이 시작보다 빠릅니다.')
    return { ...interval, from, until }
  })
  if (
    parsed.some(
      (i) => !i.eligible && i.until > start && i.from <= end && i.evidenceRevisionIds.length > 0,
    )
  )
    return { continuous: false, reasonCode: 'SOURCE_ELIGIBILITY_INTERRUPTED' }
  let coveredUntil = start
  const eligible = parsed
    .filter((i) => i.eligible && i.evidenceRevisionIds.length > 0)
    .sort((a, b) => a.from - b.from)
  for (const interval of eligible) {
    if (interval.until < start) continue
    if (interval.from > coveredUntil) break
    coveredUntil = Math.max(coveredUntil, interval.until)
    if (coveredUntil >= end) return { continuous: true, reasonCode: null }
  }
  return { continuous: false, reasonCode: 'SOURCE_CONTINUITY_UNVERIFIED' }
}
