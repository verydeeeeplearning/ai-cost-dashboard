import type { BillingLedgerMaterializeInput } from '@/application/enterprise/use-cases/materialize-billing-ledger'
import type { BillingMappingView } from '@/infrastructure/api-client/enterprise-billing-scope-api-client'
import type { BillingNativeLedgerView } from '@/infrastructure/api-client/enterprise-billing-ledger-api-client'
import type { ScenarioInput7 } from '@/application/tca/documents'
import type { MeasurementDatasetRevision } from '@/domain/enterprise/measurement-dataset'
import type { OutcomeDefinitionRevision } from '@/domain/enterprise/outcome-definition'
import { summarizeOutcomeMeasurements } from '@/domain/enterprise/measurement'
export function billingLedgerInput(
  mapping: BillingMappingView,
  fingerprint: string,
  join: BillingLedgerMaterializeInput['join'],
  current: BillingNativeLedgerView | null,
): BillingLedgerMaterializeInput {
  return {
    dataMode: 'demo',
    mappingRevisionId: mapping.revision.id,
    mappingHash: mapping.revision.payloadHash,
    admissions: mapping.revision.admissions,
    join,
    expectedFingerprint: fingerprint,
    ledgerId: current?.ledgerId ?? null,
    expectedRevisionId: current?.revision.id ?? null,
    expectedGeneration: current?.generation ?? 0,
  }
}
export function billingLedgerMatchesMapping(
  native: BillingNativeLedgerView,
  mapping: BillingMappingView,
) {
  const m = native.materialization,
    r = mapping.revision
  return (
    native.organizationId === r.organizationId &&
    native.dataMode === r.dataMode &&
    native.revision.organizationId === r.organizationId &&
    native.revision.dataMode === r.dataMode &&
    m.binding.mapping.id === r.id &&
    m.binding.mapping.payloadHash === r.payloadHash &&
    m.ledgerRevisionId === native.revision.id &&
    m.boundaryRevisionId === native.boundary.id &&
    native.revision.boundaryRevisionId === native.boundary.id
  )
}
export function billingLedgerScenario(
  initial: ScenarioInput7,
  native: BillingNativeLedgerView,
  definition: OutcomeDefinitionRevision | undefined,
  dataset: MeasurementDatasetRevision | null,
): ScenarioInput7 {
  const outcome = dataset && definition ? summarizeOutcomeMeasurements(dataset, definition) : null
  return {
    ...initial,
    tca: {
      ...initial.tca,
      organizationId: native.organizationId,
      dataMode: native.dataMode,
      boundaryRevisionId: native.boundary.id,
      boundaryHash: native.boundary.payloadHash,
      ledgerRevisionId: native.revision.id,
      ledgerHash: native.revision.payloadHash,
      outcomeDefinitionRevisionId: definition?.id ?? null,
      outcome:
        outcome?.status === 'calculated' && dataset && definition
          ? {
              status: 'calculated',
              definitionRevisionId: definition.id,
              quantity: {
                value: outcome.value,
                unit: dataset.unit,
                period: dataset.period,
                populationId: dataset.populationId,
              },
              cohortComplete: dataset.cohort.closed,
              measurementKind: outcome.measurementKind,
              confidence: outcome.confidence,
            }
          : {
              status: 'unknown',
              reasonCode:
                outcome?.status === 'unknown' ? outcome.reasonCode : 'OUTCOME_NOT_MEASURED',
            },
    },
  }
}
