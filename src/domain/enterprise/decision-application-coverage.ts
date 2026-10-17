import { InvalidInputError } from '@/domain/errors/domain-error'
import { assertDecisionFactIdentity } from './decision-fact-lineage'
import {
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  assertEnterpriseScope,
  parseEnterpriseDecimal,
  type EnterpriseScope,
} from './context'

/** 실행 원천의 coverage 설명문과 별개로 feed가 명시한 고정 적용 범위입니다. */
export interface DecisionApplicationCoverageDocument extends EnterpriseScope {
  readonly id: string
  readonly schemaVersion: 1
  readonly policyVersion: 'decision-application-coverage/1'
  readonly serviceId: string
  readonly caseId: string
  readonly decisionRecordId: string
  readonly executionPlanRevisionId: string
  readonly executionObservationRevisionId: string
  readonly populationId: string
  readonly cohortId: string
  readonly actualAppliedAt: string
  readonly appliedCount: string
  readonly targetCount: string
  readonly countUnit: string
  readonly sourceFactRevisionId: string
  readonly sourceId: string
  readonly rightsSourceRevisionId: string
  readonly sourceRecordKey: string
  readonly sourceRevision: string
  readonly sourceFactPayloadHash: string
  readonly producerEventKey: string
  readonly syntheticDependency: boolean
  readonly payloadHash: string
  readonly createdAt: string
  readonly createdBy: string
}
export function assertDecisionApplicationCoverage(value: DecisionApplicationCoverageDocument) {
  assertEnterpriseScope(value)
  assertDecisionFactIdentity(value)
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(value.sourceId))
    throw new InvalidInputError('sourceId', '명시된 원천 키가 필요합니다.')
  for (const id of [
    value.id,
    value.serviceId,
    value.caseId,
    value.decisionRecordId,
    value.executionPlanRevisionId,
    value.executionObservationRevisionId,
    value.sourceFactRevisionId,
    value.rightsSourceRevisionId,
    value.createdBy,
  ])
    assertEnterpriseUuid(id)
  assertEnterpriseTimestamp(value.actualAppliedAt, 'actualAppliedAt')
  assertEnterpriseTimestamp(value.createdAt, 'createdAt')
  const applied = parseEnterpriseDecimal(value.appliedCount),
    target = parseEnterpriseDecimal(value.targetCount)
  if (
    value.schemaVersion !== 1 ||
    value.policyVersion !== 'decision-application-coverage/1' ||
    applied.isNegative() ||
    !target.isPositive() ||
    applied.compare(target) > 0 ||
    !/^[0-9]+$/.test(value.appliedCount) ||
    !/^[0-9]+$/.test(value.targetCount) ||
    [value.populationId, value.cohortId, value.countUnit, value.producerEventKey].some(
      (x) => !x.trim() || x.length > 200,
    ) ||
    !/^[a-f0-9]{64}$/.test(value.sourceFactPayloadHash) ||
    !/^[a-f0-9]{64}$/.test(value.payloadHash) ||
    Date.parse(value.actualAppliedAt) > Date.parse(value.createdAt) ||
    (value.dataMode === 'demo' && !value.syntheticDependency)
  )
    throw new InvalidInputError(
      'coverage',
      '적용 범위는 명시된 수·단위·원천 pin과 적용 시각을 보존해야 합니다.',
    )
}
