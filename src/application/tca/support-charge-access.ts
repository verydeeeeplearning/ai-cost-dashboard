import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import { supportChargeSourceId } from '@/domain/tca/support-charge-revision'
import { readTcaSupportBindings } from './fixed-support-charges'
import { requireTcaEvidenceAccess, enterpriseDataKindForSource } from './evidence-access'
import { readTcaProjectionBindings } from './fixed-projections'
import { readAccessibleSharedResourceBindings } from './shared-resource-allocation-source'
import type { Hasher } from '@/application/ports/hasher'
import type { EnterpriseDataReference } from '@/application/enterprise/access'

/** Same-snapshot current access includes transitive fixed source ledgers, never just the new output line. */
export async function readAccessibleTcaSupportBindings(
  tx: EnterpriseReadPorts,
  context: RequestContext,
  lines: readonly CostLineRevision[],
  purpose: 'read' | 'process' | 'internal_report',
  hasher?: Hasher,
) {
  if (!lines.some((line) => supportChargeSourceId(line.tags) !== null)) return []
  if (!tx.supportCharges) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  return readTcaSupportBindings(
    tx.supportCharges,
    tx.costLedgers,
    lines,
    async (boundary, ledger) => {
      if (
        ledger.lines.some(
          (line) =>
            line.scope.kind === 'shared_pool' ||
            line.tags.some((tag) => tag.startsWith('shared-resource-allocation/')),
        )
      ) {
        if (!hasher) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
        await readAccessibleSharedResourceBindings(
          tx,
          context,
          boundary,
          ledger.lines,
          hasher,
          purpose === 'internal_report' ? 'internal_report' : 'read',
        )
      }
      const evidenceBindings = await requireTcaEvidenceAccess(
        tx,
        context,
        boundary,
        ledger.lines,
        purpose,
      )
      const references: EnterpriseDataReference[] = ledger.lines
        .filter((line) => line.origin === 'organization_record')
        .map((line) => ({
          kind: 'organization' as const,
          organizationId: boundary.organizationId,
          dataKind: enterpriseDataKindForSource(line.provenance.sourceKind),
        }))
      if (tx.costLedgers.validateProviderInputs)
        references.push(
          ...(await tx.costLedgers.validateProviderInputs(
            boundary,
            ledger.lines,
            purpose,
            context.now.toISOString(),
          )),
        )
      else if (
        ledger.lines.some((line) => line.tags.some((tag) => tag.startsWith('provider-input')))
      )
        throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
      const actor = await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: boundary.organizationId,
        action: 'enterprise.read',
        references,
      })
      if (
        ledger.lines.some((line) => line.sourceProjection !== undefined) &&
        !tx.legacyPlanProjections
      )
        throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
      const projectionBindings = tx.legacyPlanProjections
        ? await readTcaProjectionBindings(tx.legacyPlanProjections, ledger.lines)
        : []
      for (const projection of new Map(
        projectionBindings.map((fixed) => [fixed.projection.id, fixed.projection]),
      ).values()) {
        const refs = await tx.legacyPlanProjections!.requiredAccessReferences(projection)
        await tx.currentAccess.requireReadAccess({
          actor: context.actor,
          organizationId: boundary.organizationId,
          action: 'calculation.read',
          references: refs,
        })
        if (purpose === 'internal_report') {
          if (!tx.legacyPlanProjections!.requireCurrentReporting)
            throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
          await tx.legacyPlanProjections!.requireCurrentReporting(projection, actor.userId)
        }
        if (purpose === 'process')
          await tx.legacyPlanProjections!.requireCurrentProcessing(projection, actor.userId)
      }
      return { evidenceBindings, projectionBindings }
    },
  )
}
