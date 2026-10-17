import { Decimal } from '@/domain/value-objects/decimal'
import { assertSameEnterpriseScope, parseEnterpriseDecimal } from './context'
import type { ActualCostBasis } from './actuals-comparison'
import type { MeasurementDatasetRevision } from './measurement-dataset'
import {
  assertOperatingRecord,
  sameOperatingPeriod,
  type OperatingModelRecord,
  type RedeploymentPlanRecord,
} from './operating-revisions'
import { validateRedeploymentPlan, type RedeploymentStage } from './redeployment-plan'
export interface DecisionFollowupRedeploymentSource {
  readonly plan: RedeploymentPlanRecord
  readonly operating: OperatingModelRecord
}
export type DecisionFollowupRedeploymentProjection =
  | { readonly status: 'unknown'; readonly reasonCode: string }
  | {
      readonly status: 'calculated'
      readonly planRevisionId: string
      readonly planPayloadHash: string
      readonly operatingRevisionId: string
      readonly operatingPayloadHash: string
      readonly actualLaborDatasetRevisionId: string
      readonly unit: 'person_minute'
      readonly availableMinutes: string
      readonly stageMinutes: Readonly<Record<RedeploymentStage, string>>
      readonly sources: readonly {
        readonly capacitySourceId: string
        readonly roleId: string
        readonly availableMinutes: string
        readonly stageMinutes: Readonly<Record<RedeploymentStage, string>>
      }[]
      readonly events: readonly {
        readonly eventId: string
        readonly targetServiceId: string
        readonly targetServiceRevisionId: string
        readonly roleId: string
        readonly minutes: string
        readonly stage: RedeploymentStage
        readonly claimBasis: 'planned' | 'synthetic' | 'actual'
        readonly laborDatasetRevisionId: string | null
      }[]
      readonly syntheticDependency: boolean
      readonly actualResultStatus: 'planned_or_synthetic' | 'fixed_observation'
    }
export function projectDecisionFollowupRedeployment(input: {
  basis: ActualCostBasis & { readonly populationId: string; readonly cohortId: string }
  source: DecisionFollowupRedeploymentSource | null
  actualLabor: MeasurementDatasetRevision | null
  releasedLabor: { saved: string; unit: 'person_minute' | 'person_hour' } | null
}): DecisionFollowupRedeploymentProjection {
  const unknown = (reasonCode: string) => ({ status: 'unknown' as const, reasonCode })
  if (!input.source) return unknown('REDEPLOYMENT_PLAN_UNPINNED')
  if (!input.actualLabor || !input.releasedLabor) return unknown('REDEPLOYMENT_LABOR_UNFIXED')
  const { plan, operating } = input.source,
    actual = input.actualLabor
  assertOperatingRecord(plan)
  assertOperatingRecord(operating)
  for (const value of [plan, operating, actual]) assertSameEnterpriseScope(input.basis, value)
  if (plan.operatingRevisionId !== operating.id || operating.laborDatasetRevisionId !== actual.id)
    return unknown('REDEPLOYMENT_LABOR_PIN_MISMATCH')
  if (
    plan.serviceId !== input.basis.serviceId ||
    operating.serviceId !== input.basis.serviceId ||
    actual.serviceId !== input.basis.serviceId ||
    plan.serviceRevisionId !== operating.serviceRevisionId ||
    !sameOperatingPeriod(plan.plan.period, input.basis.period) ||
    !sameOperatingPeriod(operating.model.period, input.basis.period) ||
    !sameOperatingPeriod(actual.period, input.basis.period) ||
    operating.model.populationId !== input.basis.populationId ||
    actual.populationId !== input.basis.populationId ||
    actual.cohort.cohortId !== input.basis.cohortId
  )
    return unknown('REDEPLOYMENT_SCOPE_MISMATCH')
  if (
    actual.measurementKind !== 'labor' ||
    actual.unit !== input.releasedLabor.unit ||
    actual.records.some(
      (row) => row.kind !== 'labor' || row.value.status !== 'known' || row.phase !== 'alternative',
    )
  )
    return unknown('REDEPLOYMENT_LABOR_UNIT_MISMATCH')
  const roles = new Set(actual.records.flatMap((row) => (row.kind === 'labor' ? [row.roleId] : [])))
  if (plan.plan.sources.some((source) => !roles.has(source.roleId)))
    return unknown('REDEPLOYMENT_ROLE_MISMATCH')
  const released = parseEnterpriseDecimal(input.releasedLabor.saved).times(
    Decimal.fromInteger(input.releasedLabor.unit === 'person_hour' ? 60 : 1),
  )
  let allocated = Decimal.ZERO
  for (const source of plan.plan.sources)
    allocated = allocated.plus(parseEnterpriseDecimal(source.availableMinutes))
  if (allocated.compare(released) > 0) return unknown('REDEPLOYMENT_EXCEEDS_RELEASED_TIME')
  const checked = validateRedeploymentPlan(plan.plan)
  const wire = (value: Readonly<Record<RedeploymentStage, Decimal>>) => ({
    planned: value.planned.toString(),
    assignment_confirmed: value.assignment_confirmed.toString(),
    executed: value.executed.toString(),
    observed: value.observed.toString(),
  })
  const synthetic =
    plan.dataMode === 'demo' ||
    actual.provenance.syntheticDependency ||
    plan.eventBindings.some((binding) => binding.claimBasis === 'synthetic')
  return {
    status: 'calculated',
    planRevisionId: plan.id,
    planPayloadHash: plan.payloadHash,
    operatingRevisionId: operating.id,
    operatingPayloadHash: operating.payloadHash,
    actualLaborDatasetRevisionId: actual.id,
    unit: 'person_minute',
    availableMinutes: released.toString(),
    stageMinutes: wire(checked.stageMinutes),
    sources: checked.capacityUsage.map((source) => ({
      ...source,
      availableMinutes: source.availableMinutes.toString(),
      stageMinutes: wire(source.stageMinutes),
    })),
    events: plan.plan.events.map((event) => {
      const binding = plan.eventBindings.find((value) => value.eventId === event.id)!
      return {
        eventId: event.id,
        targetServiceId: event.targetServiceId,
        targetServiceRevisionId: binding.targetServiceRevisionId,
        roleId: event.roleId,
        minutes: event.minutes,
        stage: event.stage,
        claimBasis: binding.claimBasis,
        laborDatasetRevisionId: binding.laborDatasetRevisionId,
      }
    }),
    syntheticDependency: synthetic,
    actualResultStatus:
      !synthetic && plan.eventBindings.some((binding) => binding.claimBasis === 'actual')
        ? 'fixed_observation'
        : 'planned_or_synthetic',
  }
}
