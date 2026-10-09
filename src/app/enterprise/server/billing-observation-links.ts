import type {
  BillingMappingFields,
  BillingMappingRevision,
} from '@/domain/enterprise/billing-scope-mapping'
import type { EconomicEvaluationRevision } from '@/domain/enterprise/economic-evaluation'
import { enterpriseId } from '@/infrastructure/api-client/enterprise-path'
export type BillingObservationLinks = Pick<
  BillingMappingFields,
  'outcomeDatasetRevisionId' | 'valueRevisionIds' | 'economicEvaluationRevisionId'
>
export function readBillingObservationLinks(
  outcome: string,
  values: string,
  economic: string,
): BillingObservationLinks | null {
  try {
    const valueRevisionIds = values
      .split(/[,\n]/)
      .map((id) => id.trim())
      .filter(Boolean)
      .map(enterpriseId)
    if (valueRevisionIds.length > 100 || new Set(valueRevisionIds).size !== valueRevisionIds.length)
      return null
    return {
      outcomeDatasetRevisionId: outcome.trim() ? enterpriseId(outcome.trim()) : null,
      valueRevisionIds,
      economicEvaluationRevisionId: economic.trim() ? enterpriseId(economic.trim()) : null,
    }
  } catch {
    return null
  }
}
/** 조회한 native 개정은 현재 표시 중인 고정 매핑의 범위·입력 hash와 함께 대조한다. */
export function matchesBillingEconomicRevision(
  mapping: BillingMappingRevision,
  economic: EconomicEvaluationRevision,
): boolean {
  const d = economic.document,
    m = d.manifest
  return (
    mapping.economicEvaluation?.id === economic.id &&
    mapping.economicEvaluation.payloadHash === economic.payloadHash &&
    mapping.organizationId === economic.organizationId &&
    mapping.dataMode === economic.dataMode &&
    mapping.serviceId === economic.serviceId &&
    mapping.organizationId === d.organizationId &&
    mapping.dataMode === d.dataMode &&
    mapping.serviceId === d.serviceId &&
    mapping.period.start === d.period.start &&
    mapping.period.end === d.period.end &&
    mapping.period.timeZone === d.period.timeZone &&
    mapping.currency === d.currency &&
    mapping.ledger.id === m.costLedgerRevisionId &&
    mapping.ledger.payloadHash === m.costLedgerHash &&
    mapping.boundary.id === m.boundaryRevisionId &&
    mapping.boundary.payloadHash === m.boundaryHash &&
    mapping.outcome?.id === m.outcomeDatasetRevisionId &&
    mapping.outcome.payloadHash === m.outcomeDatasetHash &&
    mapping.definition.id === m.definitionRevisionId &&
    mapping.definition.payloadHash === m.definitionHash &&
    mapping.values.length === m.valueRevisions.length &&
    mapping.values.every((v) =>
      m.valueRevisions.some((r) => r.id === v.id && r.payloadHash === v.payloadHash),
    )
  )
}
