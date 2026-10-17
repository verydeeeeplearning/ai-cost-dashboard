import type { ScenarioInput7, ResultDocument3 } from '@/application/tca/documents'
import type {
  SharedResourceNativeView,
  SharedResourceSelectionFields,
} from '@/infrastructure/api-client/enterprise-shared-resource-api-client'
export function sharedLedgerMatchesSelection(
  view: SharedResourceNativeView,
  selected: SharedResourceSelectionFields,
  poolRevisionId: string,
) {
  const { revision, boundary, allocation } = view
  return (
    allocation.allocationRevisionId === selected.allocationRevisionId &&
    allocation.poolRevisionId === poolRevisionId &&
    boundary.id === selected.boundaryRevisionId &&
    boundary.allocationPolicyRevisionId === selected.allocationRevisionId &&
    revision.boundaryRevisionId === boundary.id &&
    revision.organizationId === boundary.organizationId &&
    revision.dataMode === boundary.dataMode &&
    allocation.organizationId === boundary.organizationId &&
    allocation.dataMode === boundary.dataMode
  )
}
export function sharedLedgerScenario(
  initial: ScenarioInput7,
  view: SharedResourceNativeView,
): ScenarioInput7 {
  return {
    ...initial,
    tca: {
      ...initial.tca,
      organizationId: view.boundary.organizationId,
      dataMode: view.boundary.dataMode,
      boundaryRevisionId: view.boundary.id,
      boundaryHash: view.boundary.payloadHash,
      ledgerRevisionId: view.revision.id,
      ledgerHash: view.revision.payloadHash,
      outcomeDefinitionRevisionId: null,
      outcome: { status: 'unknown', reasonCode: 'OUTCOME_NOT_MEASURED' },
    },
  }
}

/** 서버 TC의 선택 pin을 대조한다. 금액과 지문을 새로 계산하지 않는다. */
export function sharedLedgerResultMatches(
  document: ResultDocument3,
  view: SharedResourceNativeView,
) {
  const selected = document.scenario.tca,
    manifest = document.inputManifest
  return (
    document.version === 3 &&
    selected.organizationId === view.boundary.organizationId &&
    selected.dataMode === view.boundary.dataMode &&
    selected.boundaryRevisionId === view.boundary.id &&
    selected.boundaryHash === view.boundary.payloadHash &&
    selected.ledgerRevisionId === view.revision.id &&
    selected.ledgerHash === view.revision.payloadHash &&
    manifest.boundaryRevisionId === view.boundary.id &&
    manifest.boundaryHash === view.boundary.payloadHash &&
    manifest.ledgerRevisionId === view.revision.id &&
    manifest.ledgerHash === view.revision.payloadHash
  )
}
