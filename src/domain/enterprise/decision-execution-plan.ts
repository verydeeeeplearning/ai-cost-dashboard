import { InvalidInputError } from '@/domain/errors/domain-error'
import type { EnterpriseScope } from './context'
import { assertEnterpriseTimestamp, assertEnterpriseUuid } from './context'
import type { EnterpriseRevision } from './revision'
import type { LegacyDecisionWorkflowRevision } from './decision-workflow'

export type DecisionExecutionPlanRevision = Extract<
  LegacyDecisionWorkflowRevision,
  { kind: 'execution_plan' }
>
export type DecisionExecutionState = DecisionExecutionPlanRevision['fields']['state']
export const EXECUTION_OUTCOMES = [
  'partial',
  'applied',
  'failed',
  'rolled_back',
  'observed',
] as const
export interface DecisionExecutionObservation extends EnterpriseScope, EnterpriseRevision {
  readonly schemaVersion: 1
  readonly recordKind: 'execution_observation'
  readonly serviceId: string
  readonly executionPlanId: string
  readonly decisionRecordId: string
  readonly occurredAt: string
  readonly outcome: (typeof EXECUTION_OUTCOMES)[number]
  readonly description: string
  readonly correctsObservationRevisionId: string | null
  readonly syntheticDependency: true
}
export function assertDecisionExecutionObservation(value: DecisionExecutionObservation) {
  for (const id of [
    value.executionPlanId,
    value.decisionRecordId,
    value.correctsObservationRevisionId,
  ].filter((id): id is string => id !== null))
    assertEnterpriseUuid(id)
  assertEnterpriseTimestamp(value.occurredAt, 'occurredAt')
  if (
    !EXECUTION_OUTCOMES.includes(value.outcome) ||
    !value.syntheticDependency ||
    !value.description.trim() ||
    value.description.length > 2000 ||
    Date.parse(value.occurredAt) > Date.parse(value.createdAt)
  )
    throw new InvalidInputError('observation', '합성 적용 증거의 내용과 발생 시각이 필요합니다.')
}
const transitions: Record<DecisionExecutionState, readonly DecisionExecutionState[]> = {
  planned: ['in_progress', 'cancelled'],
  in_progress: ['applied', 'failed', 'cancelled'],
  applied: ['observing', 'failed', 'rolled_back'],
  observing: ['completed', 'failed', 'rolled_back'],
  completed: ['rolled_back'],
  failed: ['in_progress', 'cancelled', 'rolled_back'],
  cancelled: [],
  rolled_back: [],
}
export function assertDecisionExecutionTransition(
  from: DecisionExecutionState,
  to: DecisionExecutionState,
  observations: readonly DecisionExecutionObservation[],
) {
  if (!transitions[from].includes(to))
    throw new InvalidInputError('state', '허용되지 않은 실행 상태 전이입니다.')
  const corrected = new Set(observations.map((row) => row.correctsObservationRevisionId))
  const current = observations.filter((row) => !corrected.has(row.id))
  const required =
    to === 'applied'
      ? 'applied'
      : to === 'completed'
        ? 'observed'
        : to === 'rolled_back'
          ? 'rolled_back'
          : to === 'failed'
            ? 'failed'
            : null
  if (required && current.at(-1)?.outcome !== required)
    throw new InvalidInputError('observation', '실행 상태에 맞는 최신 적용 증거가 필요합니다.')
}
