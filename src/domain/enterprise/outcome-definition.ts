import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterprisePeriod,
  assertEnterpriseScope,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  type EnterprisePeriod,
  type EnterpriseQuantityUnit,
  type EnterpriseScope,
} from './context'
import { assertEnterpriseRevision, type EnterpriseRevision } from './revision'
import { assertEnterpriseText } from './business-service'

export type OutcomeMeasurementKind = 'joint_quality_slo' | 'completion' | 'draft_acceptance'
/** 결과 단위·판정과 재시도 정책은 고정 개정이며 과거 측정에 소급 적용하지 않습니다. */
export interface OutcomeDefinitionRevision extends EnterpriseScope, EnterpriseRevision {
  readonly serviceId: string
  readonly status: 'draft' | 'complete'
  readonly outcomeKind: OutcomeMeasurementKind
  readonly outcomeUnit: string
  readonly unit: EnterpriseQuantityUnit
  readonly period: EnterprisePeriod
  readonly populationId: string
  readonly deduplicationRule: 'outcome_id'
  readonly completionRule: string | null
  readonly qualityRule: string | null
  readonly sloRule: string | null
  readonly maxAttempts: number
  readonly reworkDeadline: string
  readonly humanReviewPolicy: string | null
  readonly failurePolicy: string | null
}
export function assertOutcomeDefinitionRevision(value: OutcomeDefinitionRevision): void {
  assertEnterpriseRevision(value)
  assertEnterpriseScope(value)
  assertEnterpriseUuid(value.serviceId, 'serviceId')
  assertEnterprisePeriod(value.period)
  assertEnterpriseText(value.outcomeUnit, 'outcomeUnit')
  assertEnterpriseText(value.populationId, 'populationId')
  if (
    !['draft', 'complete'].includes(value.status) ||
    !['joint_quality_slo', 'completion', 'draft_acceptance'].includes(value.outcomeKind) ||
    !['item', 'request'].includes(value.unit) ||
    value.deduplicationRule !== 'outcome_id'
  )
    throw new InvalidInputError(
      'definition',
      '결과 정의의 상태·종류·단위·중복 정책이 유효하지 않습니다.',
    )
  if (!Number.isSafeInteger(value.maxAttempts) || value.maxAttempts < 1 || value.maxAttempts > 100)
    throw new InvalidInputError('maxAttempts', '재시도는 1~100회의 시도 상한을 명시해야 합니다.')
  assertEnterpriseTimestamp(value.reworkDeadline, 'reworkDeadline')
  if (Date.parse(value.reworkDeadline) < Date.parse(value.period.end))
    throw new InvalidInputError(
      'reworkDeadline',
      '재작업 기한은 관측 기간 종료보다 앞설 수 없습니다.',
    )
  for (const field of [
    'completionRule',
    'qualityRule',
    'sloRule',
    'humanReviewPolicy',
    'failurePolicy',
  ] as const)
    if (value[field] !== null) assertEnterpriseText(value[field], field, 2000)
  if (
    value.status === 'complete' &&
    (value.completionRule === null ||
      value.humanReviewPolicy === null ||
      value.failurePolicy === null ||
      (value.outcomeKind === 'joint_quality_slo' &&
        (value.qualityRule === null || value.sloRule === null)))
  )
    throw new InvalidInputError(
      'definition',
      '완성된 결과 정의에는 완료·검수·실패와 해당 품질·SLO 정책이 필요합니다.',
    )
}
