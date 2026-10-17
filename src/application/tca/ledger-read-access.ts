import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { EnterpriseDataReference } from '@/application/enterprise/access'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLedgerRevision } from '@/domain/tca/cost-ledger'
import { requireTcaEvidenceAccess, enterpriseDataKindForSource } from './evidence-access'
import { readTcaProjectionBindings } from './fixed-projections'
import { readAccessibleTcaSupportBindings } from './support-charge-access'
import { readAccessibleSharedResourceBindings } from './shared-resource-allocation-source'
import type { Hasher } from '@/application/ports/hasher'

/** 고정 상세 조회도 원천 plan·지원료의 모든 현재 read 권한을 확인한다. */
export async function requireTcaLedgerReadAccess(
  tx: EnterpriseReadPorts,
  context: RequestContext,
  boundary: CostBoundaryRevision,
  ledger: CostLedgerRevision,
  hasher: Hasher,
  purpose: 'read' | 'internal_report' = 'read',
): Promise<void> {
  const references: EnterpriseDataReference[] = ledger.lines
    .filter((line) => line.origin === 'organization_record')
    .map((line) => ({
      kind: 'organization',
      organizationId: boundary.organizationId,
      dataKind: enterpriseDataKindForSource(line.provenance.sourceKind),
    }))
  if (boundary.target.type === 'project')
    references.push({
      kind: 'organization',
      organizationId: boundary.organizationId,
      dataKind: 'project',
    })
  const actor = await tx.currentAccess.requireReadAccess({
    actor: context.actor,
    organizationId: boundary.organizationId,
    action: 'enterprise.read',
    references,
  })
  if (ledger.lines.some((line) => line.tags.some((tag) => tag.startsWith('provider-input')))) {
    if (!tx.costLedgers.validateProviderInputs)
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    references.push(
      ...(await tx.costLedgers.validateProviderInputs(
        boundary,
        ledger.lines,
        purpose,
        context.now.toISOString(),
      )),
    )
    await tx.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: boundary.organizationId,
      action: 'enterprise.read',
      references,
    })
  }
  if (ledger.lines.some((line) => line.tags.some((tag) => tag.startsWith('legacy-service-')))) {
    if (!tx.costLedgers.validateLegacyServiceMappings)
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    references.push(
      ...(await tx.costLedgers.validateLegacyServiceMappings(
        boundary,
        ledger.lines,
        purpose,
        context.now.toISOString(),
      )),
    )
    await tx.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: boundary.organizationId,
      action: 'enterprise.read',
      references,
    })
  }
  await requireTcaEvidenceAccess(tx, context, boundary, ledger.lines, purpose)
  if (ledger.lines.some((line) => line.sourceProjection !== undefined) && !tx.legacyPlanProjections)
    throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  if (tx.legacyPlanProjections) {
    const bindings = await readTcaProjectionBindings(tx.legacyPlanProjections, ledger.lines)
    for (const projection of new Map(
      bindings.map((b) => [b.projection.id, b.projection]),
    ).values()) {
      if (purpose === 'internal_report') {
        if (!tx.legacyPlanProjections.requireCurrentReporting)
          throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
        await tx.legacyPlanProjections.requireCurrentReporting(projection, actor.userId)
      }
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: boundary.organizationId,
        action: 'calculation.read',
        references: await tx.legacyPlanProjections.requiredAccessReferences(projection),
      })
    }
  }
  await readAccessibleTcaSupportBindings(tx, context, ledger.lines, purpose, hasher)
  await readAccessibleSharedResourceBindings(tx, context, boundary, ledger.lines, hasher, purpose)
}
