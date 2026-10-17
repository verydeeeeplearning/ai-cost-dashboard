import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { EnterpriseDataKind } from '@/application/enterprise/access'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import type { EnterpriseSourceKind } from '@/domain/enterprise/context'
import { decideEnterpriseSourceUse } from '@/domain/enterprise/source-rights'
import { tcaDecisionInputReferences } from './decision-input-access'
import { readTcaEvidenceBindings, type TcaFixedEvidence } from './fixed-evidence'
import { PUBLIC_GPU_PROFILE_LINE_PREFIX } from '@/application/enterprise/public-gpu-proof'

export const enterpriseDataKindForSource = (source: EnterpriseSourceKind): EnterpriseDataKind =>
  source === 'organization_invoice'
    ? 'billing'
    : source === 'labor_record' || source === 'telemetry'
      ? 'measurement'
      : source === 'commercial_contract'
        ? 'commercial_contract'
        : 'organization_reference'
/** 새 처리와 과거 조회의 이용권을 구분하고 비용 원천의 자료 권한을 확인한다. */
export async function requireTcaEvidenceAccess(
  tx: EnterpriseReadPorts,
  context: RequestContext,
  boundary: CostBoundaryRevision,
  lines: readonly CostLineRevision[],
  purpose: 'read' | 'process' | 'internal_report',
): Promise<readonly TcaFixedEvidence[]> {
  if (lines.some((line) => line.sourceLineKey.startsWith(PUBLIC_GPU_PROFILE_LINE_PREFIX))) {
    if (!tx.publicGpuCostAccess) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    await tx.publicGpuCostAccess.requireAccess(context, boundary, lines, purpose)
  }
  if (
    lines.some((line) =>
      line.tags.some(
        (tag) =>
          tag.startsWith('historical-public-electricity') ||
          tag.startsWith('electricity-profile/') ||
          tag.startsWith('electricity-tariff/'),
      ),
    )
  ) {
    if (!tx.publicElectricityCostAccess) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    await tx.publicElectricityCostAccess.requireAccess(context, boundary, lines, purpose)
  }
  if (lines.some((line) => line.sourceDecisionModel !== undefined)) {
    if (!tx.decisionModelCostAccess) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    await tx.decisionModelCostAccess.requireAccess(context, boundary, lines, purpose)
  }
  if (lines.some((line) => line.sourceDecisionFact !== undefined)) {
    await tx.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: boundary.organizationId,
      action: 'enterprise.read',
      references: await tcaDecisionInputReferences(tx, boundary, lines, context, purpose),
    })
  }
  if (boundary.fxPolicyRevisionId !== null) {
    const fx = await tx.costLedgers.readFxReference?.(boundary, boundary.fxPolicyRevisionId)
    if (fx === undefined) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    if (fx === null) throw new PlatformError('INTEGRITY_VIOLATION')
    if (fx.scope === 'organization')
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: boundary.organizationId,
        action: 'enterprise.read',
        references: [
          {
            kind: 'organization',
            organizationId: boundary.organizationId,
            dataKind: 'organization_reference',
          },
        ],
      })
  }

  const result: TcaFixedEvidence[] = []
  for (const fixed of await readTcaEvidenceBindings(tx.evidence, boundary, lines)) {
    const source = fixed.binding.source
    if (source.context.scope === 'organization')
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: boundary.organizationId,
        action: 'enterprise.read',
        references: [
          {
            kind: 'organization',
            organizationId: boundary.organizationId,
            dataKind: enterpriseDataKindForSource(source.sourceKind),
          },
        ],
      })
    if (purpose === 'process') {
      let processingRights
      try {
        processingRights = await tx.evidence.requireCurrentRights(
          source.context,
          source.id,
          ['read', 'process', 'internal_report'],
          context.now.toISOString(),
        )
      } catch (error) {
        if (!(error instanceof PlatformError) || error.code !== 'VALIDATION_BLOCKED') throw error
        const control = await tx.evidence.getSourceControl(source.context, source.id)
        const rights = control?.currentRightsRevisionId
          ? await tx.evidence.getRightsRevision(source.context, control.currentRightsRevisionId)
          : null
        if (control?.state === 'access_restricted')
          throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
        if (rights !== null) {
          const denied = (['read', 'process', 'internal_report'] as const)
            .map((use) => decideEnterpriseSourceUse(rights, use, context.now.toISOString()))
            .filter((decision) => !decision.allowed)
          if (
            denied.some((decision) =>
              ['denied', 'expired', 'not_effective'].includes(decision.reason),
            )
          )
            throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
          if (denied.length > 0) throw new PlatformError('VALIDATION_REQUIRED')
        }
        throw error
      }
      result.push({ ...fixed, processingRights })
    } else {
      const control = await tx.evidence.getSourceControl(source.context, source.id)
      const rights = control?.currentRightsRevisionId
        ? await tx.evidence.getRightsRevision(source.context, control.currentRightsRevisionId)
        : null
      if (
        !rights ||
        control?.state === 'access_restricted' ||
        !decideEnterpriseSourceUse(rights, 'read', context.now.toISOString()).allowed
      )
        throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      if (purpose === 'internal_report')
        await tx.evidence.requireCurrentRights(
          source.context,
          source.id,
          ['read', 'internal_report'],
          context.now.toISOString(),
        )
      result.push(fixed)
    }
  }
  return result
}
