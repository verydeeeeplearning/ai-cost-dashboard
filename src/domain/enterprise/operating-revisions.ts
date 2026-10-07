import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import type { Money } from '@/domain/value-objects/money'
import {
  assertBusinessService,
  assertEnterpriseText,
  type BusinessService,
} from './business-service'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  assertEnterpriseEvidenceRef,
  assertSameEnterpriseScope,
  type EnterpriseScope,
  type EnterpriseEvidenceRef,
} from './context'
import { assertEnterpriseRevision, type EnterpriseRevision } from './revision'
import { validateOperatingModel, type OperatingModel } from './operating-model'
import {
  calculateAssistedOperatingTime,
  calculateHumanTimeBreakEvenFraction,
  type AiAssistedWorkInput,
} from './operating-time'
import { applyDemandPolicy, type DemandPolicy } from './demand-policy'
import { validateRedeploymentPlan, type RedeploymentPlan } from './redeployment-plan'

export type OperatingRecordKind = 'operating_model' | 'demand_policy' | 'redeployment_plan'
export interface OperatingIdentity extends BusinessService {
  readonly kind: OperatingRecordKind
  readonly serviceId: string
}
export interface OperatingPricing {
  readonly inputPricePerMillion: Money
  readonly outputPricePerMillion: Money
  readonly humanPricePerMinute: Money
  readonly additionalCost: Money
}
interface OperatingRecordBase extends EnterpriseScope, EnterpriseRevision {
  readonly kind: OperatingRecordKind
  readonly serviceId: string
  readonly serviceRevisionId: string
  readonly name: string
  readonly evidenceRefs: readonly EnterpriseEvidenceRef[]
}
export interface OperatingModelRecord extends OperatingRecordBase {
  readonly kind: 'operating_model'
  readonly model: OperatingModel
  readonly assisted: AiAssistedWorkInput
  readonly laborDatasetRevisionId: string | null
  readonly pricing: OperatingPricing | null
  readonly claimBasis: 'assumption'
}
export interface DemandPolicyRecord extends OperatingRecordBase {
  readonly kind: 'demand_policy'
  readonly operatingRevisionId: string
  readonly policy: DemandPolicy
  readonly operationallyApplied: false
}
export interface OperatingCalculationRef {
  readonly kind: 'calculation_run'
  readonly calculationRunId: string
  readonly scenarioRevisionId: string
  readonly resultHash: string
  readonly classificationBindingRevisionIds?: readonly string[]
}
export interface OperatingExecutionRef {
  readonly kind: 'operational_execution'
  readonly revisionId: string
}
export interface RedeploymentEventBinding {
  readonly eventId: string
  readonly targetServiceRevisionId: string
  readonly evidenceRef: EnterpriseEvidenceRef | null
  readonly execution: OperatingCalculationRef | OperatingExecutionRef | null
  readonly laborDatasetRevisionId: string | null
  readonly claimBasis: 'planned' | 'synthetic' | 'actual'
}
export interface RedeploymentPlanRecord extends OperatingRecordBase {
  readonly kind: 'redeployment_plan'
  readonly operatingRevisionId: string
  readonly plan: RedeploymentPlan
  readonly eventBindings: readonly RedeploymentEventBinding[]
}
export type OperatingRecord = OperatingModelRecord | DemandPolicyRecord | RedeploymentPlanRecord
export function assertOperatingIdentity(identity: OperatingIdentity) {
  assertBusinessService(identity)
}
export function sameOperatingPeriod(
  a: { start: string; end: string; timeZone: string },
  b: { start: string; end: string; timeZone: string },
) {
  return a.start === b.start && a.end === b.end && a.timeZone === b.timeZone
}
export function assertOperatingRecord(record: OperatingRecord): void {
  assertEnterpriseScope(record)
  assertEnterpriseRevision(record)
  assertEnterpriseUuid(record.serviceId, 'serviceId')
  assertEnterpriseUuid(record.serviceRevisionId, 'serviceRevisionId')
  assertEnterpriseText(record.name, 'name', 200)
  for (const ref of record.evidenceRefs) assertEnterpriseEvidenceRef(ref, record)
  if (record.schemaVersion !== 1)
    throw new InvalidInputError('schemaVersion', '지원하는 운영 개정 버전은 1입니다.')
  if (record.kind === 'operating_model') {
    assertSameEnterpriseScope(record, record.model.scope)
    assertSameEnterpriseScope(record, record.assisted.scope)
    validateOperatingModel(record.model)
    calculateAssistedOperatingTime(record.assisted)
    if (
      !sameOperatingPeriod(record.model.period, record.assisted.demand.period) ||
      record.model.populationId !== record.assisted.demand.populationId
    )
      throw new InvalidInputError('assisted', '운영 그래프와 공수의 기간·모집단이 같아야 합니다.')
  } else if (record.kind === 'demand_policy') {
    assertSameEnterpriseScope(record, record.policy.scope)
    applyDemandPolicy(
      record,
      {
        value: '0',
        unit: record.policy.unit,
        period: record.policy.period,
        populationId: record.policy.populationId,
      },
      record.policy,
    )
  } else {
    assertSameEnterpriseScope(record, record.plan.scope)
    validateRedeploymentPlan(record.plan)
    if (
      record.eventBindings.length !== record.plan.events.length ||
      new Set(record.eventBindings.map((b) => b.eventId)).size !== record.eventBindings.length
    )
      throw new InvalidInputError(
        'eventBindings',
        '각 사건에는 정확히 하나의 고정 참조 묶음이 필요합니다.',
      )
    for (const event of record.plan.events) {
      const binding = record.eventBindings.find((b) => b.eventId === event.id)
      if (
        !binding ||
        (event.stage === 'planned'
          ? binding.claimBasis !== 'planned'
          : binding.evidenceRef === null) ||
        ((event.stage === 'executed' || event.stage === 'observed') &&
          binding.execution === null) ||
        (event.stage === 'observed' && binding.laborDatasetRevisionId === null)
      )
        throw new InvalidInputError(
          'eventBindings',
          '실행과 관측에는 별도의 고정 실행·공수 자료가 필요합니다.',
        )
      if (
        binding.claimBasis === 'actual' &&
        (binding.execution?.kind !== 'operational_execution' ||
          binding.laborDatasetRevisionId === null ||
          record.dataMode !== 'customer')
      )
        throw new InvalidInputError(
          'claimBasis',
          '실제 관측은 고객 모드의 고정 운영 실행과 공수 자료가 필요합니다.',
        )
    }
  }
}
export function summarizeOperatingRecord(record: OperatingModelRecord) {
  assertOperatingRecord(record)
  const time = calculateAssistedOperatingTime(record.assisted)
  return {
    time,
    humanTimeThreshold: calculateHumanTimeBreakEvenFraction(record.assisted),
    claimBasis: 'assumption' as const,
    financialBreakEven: {
      status: 'not_evaluated' as const,
      reason: 'COST_MUST_BE_RECALCULATED_PER_SCENARIO' as const,
    },
    availableRedeploymentMinutes:
      time.netMinutes.compare(Decimal.ZERO) > 0 ? time.netMinutes : Decimal.ZERO,
  }
}
