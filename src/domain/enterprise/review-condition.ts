import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterpriseTimestamp,
  assertEnterprisePeriod,
  parseEnterpriseDecimal,
  type EnterpriseScope,
  type EnterprisePeriod,
} from './context'
import { assertEnterpriseRevision, type EnterpriseRevision } from './revision'
export type ReviewCondition =
  | { readonly kind: 'manual' }
  | { readonly kind: 'deadline'; readonly dueAt: string }
  | { readonly kind: 'evidence_event'; readonly event: 'corrected' | 'rejected' | 'withdrawn' }
  | {
      readonly kind: 'metric'
      readonly metric: string
      readonly period: EnterprisePeriod
      readonly operator: 'gt' | 'gte' | 'lt' | 'lte'
      readonly threshold: string
      readonly unit: string
    }
export interface ReviewConditionRevision extends EnterpriseRevision, EnterpriseScope {
  readonly serviceId: string
  readonly targetRevisionId: string
  readonly condition: ReviewCondition
}
export type ReviewSignalState = 'open' | 'acknowledged' | 'resolved' | 'deferred'
export interface ReviewSignalRevision extends EnterpriseRevision, EnterpriseScope {
  readonly serviceId: string
  readonly conditionRevisionId: string
  readonly targetRevisionId: string
  readonly causeKey: string
  readonly state: ReviewSignalState
  readonly newEvaluationRunId: string | null
  readonly syntheticDependency: boolean
}
export function assertReviewCondition(value: ReviewCondition): void {
  if (value.kind === 'deadline') assertEnterpriseTimestamp(value.dueAt, 'dueAt')
  if (value.kind === 'metric') {
    assertEnterprisePeriod(value.period)
    parseEnterpriseDecimal(value.threshold)
    if (!value.metric.trim() || !value.unit.trim())
      throw new InvalidInputError('condition', '지표와 단위가 필요합니다.')
  }
}
export function evaluateReviewCondition(
  c: ReviewCondition,
  data: {
    readonly now: string
    readonly manual?: boolean
    readonly event?: string
    readonly metric?: {
      readonly metric: string
      readonly period: EnterprisePeriod
      readonly value: string
      readonly unit: string
    } | null
  },
): 'matched' | 'not_matched' | 'undetermined' {
  assertReviewCondition(c)
  assertEnterpriseTimestamp(data.now, 'now')
  switch (c.kind) {
    case 'manual':
      return data.manual === undefined ? 'undetermined' : data.manual ? 'matched' : 'not_matched'
    case 'deadline':
      return Date.parse(data.now) >= Date.parse(c.dueAt) ? 'matched' : 'not_matched'
    case 'evidence_event':
      return data.event === undefined
        ? 'undetermined'
        : data.event === c.event
          ? 'matched'
          : 'not_matched'
    case 'metric':
      if (
        !data.metric ||
        data.metric.metric !== c.metric ||
        data.metric.unit !== c.unit ||
        data.metric.period.timeZone !== c.period.timeZone ||
        Date.parse(data.metric.period.start) !== Date.parse(c.period.start) ||
        Date.parse(data.metric.period.end) !== Date.parse(c.period.end)
      )
        return 'undetermined'
      {
        const v = parseEnterpriseDecimal(data.metric.value).compare(
          parseEnterpriseDecimal(c.threshold),
        )
        return { gt: v > 0, gte: v >= 0, lt: v < 0, lte: v <= 0 }[c.operator]
          ? 'matched'
          : 'not_matched'
      }
  }
}
export function transitionReviewSignal(
  previous: ReviewSignalState,
  next: ReviewSignalState,
): ReviewSignalState {
  const allowed: Record<ReviewSignalState, readonly ReviewSignalState[]> = {
    open: ['acknowledged', 'resolved', 'deferred'],
    acknowledged: ['resolved', 'deferred'],
    deferred: ['open', 'acknowledged', 'resolved'],
    resolved: [],
  }
  if (!allowed[previous].includes(next))
    throw new InvalidInputError('state', '후속 신호의 상태 전이가 올바르지 않습니다.')
  return next
}
export function assertReviewSignal(value: ReviewSignalRevision): void {
  assertEnterpriseRevision(value)
  if (!value.causeKey.trim() || value.causeKey.length > 200)
    throw new InvalidInputError('causeKey', '명시적 원인 사건 키가 필요합니다.')
  if (value.state === 'resolved' && value.newEvaluationRunId === null)
    throw new InvalidInputError(
      'newEvaluationRunId',
      '해결한 신호는 새 고정 평가에 연결해야 합니다.',
    )
}
