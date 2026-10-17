import 'server-only'
import type { Hasher } from '@/application/ports/hasher'
import { decisionValueEffectOrigin } from '@/application/enterprise/decision-value-effect-origin'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseDataReference } from '@/application/enterprise/access'
import type { ObservationReadPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import type { DecisionFollowupReadPorts } from '@/application/enterprise/ports/decision-followup-comparisons'
import type { DecisionValueAttributionSourceReader } from '@/application/enterprise/ports/decision-value-attributions'
import type {
  CreateDecisionValueAttribution,
  StoredDecisionValueAttribution,
} from '@/application/enterprise/dtos/decision-value-attribution'
import type { DecisionValueEffectOrigin } from '@/domain/enterprise/decision-value-attribution'
import { assertValueClaim } from '@/domain/enterprise/realized-value'

const present = <T>(value: T | null) => {
  if (value === null) throw new PlatformError('NOT_FOUND')
  return value
}
export class DrizzleDecisionValueAttributionSourceReader implements DecisionValueAttributionSourceReader {
  constructor(
    private readonly native: ObservationReadPorts,
    private readonly comparisons: DecisionFollowupReadPorts,
    private readonly hasher: Hasher,
  ) {}
  async hydrate(
    c: RequestContext,
    input: CreateDecisionValueAttribution,
    purpose: 'read' | 'process' | 'internal_report',
  ) {
    const comparison = present(
      await this.comparisons.comparisons.getById(input, input.comparisonId),
    )
    if (
      comparison.caseId !== input.caseId ||
      comparison.payloadHash !== input.comparisonPayloadHash
    )
      throw new PlatformError('FINGERPRINT_CHANGED')
    const restrictions = await this.comparisons.sources.requireCurrentSources(
      c,
      comparison,
      purpose,
    )
    if (purpose === 'process' && restrictions?.length)
      throw new PlatformError('VALIDATION_REQUIRED', 'VALUE_COMPARISON_RESTRICTED')
    const claim = present(
      await this.native.observations.getRevision(input, 'value_claim', input.valueClaimRevisionId),
    )
    if (
      claim.recordKind !== 'value_claim' ||
      claim.payloadHash !== input.valueClaimPayloadHash ||
      claim.serviceId !== comparison.result.basis.serviceId
    )
      throw new PlatformError('FINGERPRINT_CHANGED')
    assertValueClaim(claim)
    const head = await this.native.observations.current(input, 'value_claim', claim.entityId)
    const currentClaim = head?.revision.recordKind === 'value_claim' ? head.revision : null
    if (purpose === 'process' && (!currentClaim || currentClaim.id !== claim.id))
      throw new PlatformError('STALE_REVISION')
    for (const id of claim.evidenceRevisionIds)
      await this.native.observationReferences.require(
        input,
        claim.serviceId,
        'value_evidence',
        id,
        c,
        purpose,
      )
    const references: EnterpriseDataReference[] = [
      { kind: 'organization', organizationId: input.organizationId, dataKind: 'value' },
    ]
    let effectOrigin: DecisionValueEffectOrigin
    if (claim.kind === 'potential_labor') {
      const id = comparison.selection.actualLaborDatasetRevisionId
      if (!id || comparison.result.labor.status !== 'calculated')
        throw new PlatformError('VALIDATION_REQUIRED', 'VALUE_LABOR_BASIS_MISSING')
      const dataset = present(await this.native.measurements.getDatasetRevision(input, id))
      if (!claim.evidenceRevisionIds.includes(id))
        throw new PlatformError('VALIDATION_REQUIRED', 'VALUE_FIXED_EVIDENCE_MISSING')
      references.push({
        kind: 'organization',
        organizationId: input.organizationId,
        dataKind: 'measurement',
      })
      if (
        dataset.measurementKind !== 'labor' ||
        dataset.records.some((row) => row.kind !== 'labor')
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      effectOrigin = await decisionValueEffectOrigin(
        input,
        dataset.records.flatMap((row) => (row.kind === 'labor' ? [row.economicEventId] : [])),
        claim.kind,
        this.hasher,
      )
    } else if (claim.kind === 'cash_saving') {
      const id = comparison.selection.actualCostLedgerRevisionId
      if (!id || comparison.result.cost.status !== 'calculated')
        throw new PlatformError('VALIDATION_REQUIRED', 'VALUE_COST_BASIS_MISSING')
      const ledger = present(await this.native.costLedgers.getLedgerRevision(input, id))
      if (!claim.evidenceRevisionIds.includes(id))
        throw new PlatformError('VALIDATION_REQUIRED', 'VALUE_FIXED_EVIDENCE_MISSING')
      references.push({
        kind: 'organization',
        organizationId: input.organizationId,
        dataKind: 'billing',
      })
      effectOrigin = await decisionValueEffectOrigin(
        input,
        ledger.lines.map((row) => row.economicEventId),
        claim.kind,
        this.hasher,
      )
    } else throw new PlatformError('VALIDATION_REQUIRED', 'VALUE_ATTRIBUTION_SOURCE_NOT_CONNECTED')
    const currentRestrictions = [
      ...(restrictions ?? []),
      ...(!currentClaim
        ? ['VALUE_CURRENT_REVIEW_UNAVAILABLE']
        : currentClaim.id !== claim.id
          ? ['VALUE_CLAIM_NOT_CURRENT']
          : []),
      ...(currentClaim?.state === 'rejected' ? ['VALUE_CLAIM_REJECTED'] : []),
    ]
    return {
      comparison,
      claim,
      currentClaim,
      currentRestrictions,
      effectOrigin,
      dataReferences: references,
    }
  }
  async requireCurrentSources(
    c: RequestContext,
    document: StoredDecisionValueAttribution,
    purpose: 'read' | 'process' | 'internal_report',
  ) {
    await this.hydrate(
      c,
      {
        organizationId: document.organizationId,
        dataMode: document.dataMode,
        caseId: document.caseId,
        comparisonId: document.comparisonId,
        comparisonPayloadHash: document.comparisonPayloadHash,
        valueClaimRevisionId: document.valueClaimRevisionId,
        valueClaimPayloadHash: document.valueClaimPayloadHash,
        resolution: document.resolution,
        logicalCommandId: document.logicalCommandId,
      },
      purpose,
    )
  }
}
