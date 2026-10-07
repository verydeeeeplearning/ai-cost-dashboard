import { InvalidInputError } from '@/domain/errors/domain-error'
import { Money } from '@/domain/value-objects/money'
import {
  assertEnterprisePeriod,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
  type EnterprisePeriod,
  type EnterpriseScope,
} from './context'
import { assertUniqueEnterpriseUuids } from './business-service'

export interface PortfolioEvaluationRef extends EnterpriseScope {
  readonly portfolioRevisionId: string
  readonly evaluationRunId: string
  readonly fingerprint: string
}
export interface PortfolioDecisionRecord extends PortfolioEvaluationRef {
  readonly id: string
  readonly disposition?: 'selected' | 'deferred' | 'validation_requested'
  readonly followUpConditions?: readonly string[]
  readonly selectedChoiceIds: readonly string[]
  readonly reason: string
  readonly recordedAt: string
  readonly recordedBy: string
  readonly supersedesRecordId: string | null
}
export interface PortfolioAuthorizationRecord extends PortfolioEvaluationRef {
  readonly id: string
  readonly period: EnterprisePeriod
  readonly budgetBasis: 'cash' | 'period_cost' | 'commitment'
  readonly limit: Money
  readonly reason: string
  readonly conditions: readonly string[]
  readonly approvedAt: string
  readonly approvedBy: string
  readonly supersedesAuthorizationId: string | null
}

export function assertPortfolioAuthorization(
  record: PortfolioAuthorizationRecord,
  evaluation: PortfolioEvaluationRef,
): void {
  assertSameEnterpriseScope(evaluation, record)
  for (const field of ['id', 'portfolioRevisionId', 'evaluationRunId', 'approvedBy'] as const)
    assertEnterpriseUuid(record[field], field)
  if (
    record.portfolioRevisionId.toLowerCase() !== evaluation.portfolioRevisionId.toLowerCase() ||
    record.evaluationRunId.toLowerCase() !== evaluation.evaluationRunId.toLowerCase() ||
    !/^[a-f0-9]{64}$/.test(record.fingerprint) ||
    record.fingerprint !== evaluation.fingerprint
  )
    throw new InvalidInputError('evaluation', '승인은 같은 고정 조합 평가를 참조해야 한다.')
  assertEnterprisePeriod(record.period)
  assertEnterpriseTimestamp(record.approvedAt, 'approvedAt')
  if (
    !record.reason.trim() ||
    !['cash', 'period_cost', 'commitment'].includes(record.budgetBasis) ||
    record.limit.isNegative()
  )
    throw new InvalidInputError('authorization', '승인 이유·한도·예산 기준이 필요하다.')
  if (record.supersedesAuthorizationId !== null) {
    assertEnterpriseUuid(record.supersedesAuthorizationId, 'supersedesAuthorizationId')
    if (record.id.toLowerCase() === record.supersedesAuthorizationId.toLowerCase())
      throw new InvalidInputError('supersedesAuthorizationId', '승인이 자기 자신을 대체할 수 없다.')
  }
}

export function assertPortfolioDecisionRecord(
  record: PortfolioDecisionRecord,
  evaluation: PortfolioEvaluationRef,
  allowedChoiceIds: readonly string[],
): void {
  assertSameEnterpriseScope(evaluation, record)
  assertEnterpriseUuid(record.id, 'id')
  assertEnterpriseUuid(record.recordedBy, 'recordedBy')
  assertEnterpriseTimestamp(record.recordedAt, 'recordedAt')
  assertUniqueEnterpriseUuids(record.selectedChoiceIds, 'selectedChoiceIds')
  if (
    record.portfolioRevisionId !== evaluation.portfolioRevisionId ||
    record.evaluationRunId !== evaluation.evaluationRunId ||
    record.fingerprint !== evaluation.fingerprint ||
    !record.reason.trim() ||
    record.selectedChoiceIds.some((id) => !allowedChoiceIds.includes(id)) ||
    (record.disposition !== undefined &&
      !['selected', 'deferred', 'validation_requested'].includes(record.disposition)) ||
    (record.disposition !== undefined &&
      record.disposition !== 'selected' &&
      record.selectedChoiceIds.length > 0) ||
    (record.followUpConditions ?? []).some((condition) => !condition.trim())
  )
    throw new InvalidInputError('selection', '선택 사건은 고정 조합 평가와 이유를 보존해야 한다.')
}
