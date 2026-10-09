import { PlatformError } from '@/application/platform/platform-errors'
import type { BusinessServiceRepository } from '@/application/enterprise/ports/business-service-repository'
import type { EnterpriseEvidenceRepository } from '@/application/enterprise/ports/evidence-repository'
import type { EnterpriseDataReference } from '@/application/enterprise/access'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { decideEnterpriseSourceUse } from '@/domain/enterprise/source-rights'
import { enterpriseDataKindForSource } from './evidence-access'
import type { LegacyServiceAllocationPin } from '@/domain/tca/legacy-service-allocation'

export async function readLegacyServiceBindings(
  scope: EnterpriseScope,
  pins: readonly LegacyServiceAllocationPin[],
  services: Pick<BusinessServiceRepository, 'getWorkloadBindingRevision'>,
  evidence: Pick<
    EnterpriseEvidenceRepository,
    'readFixedEvidenceBinding' | 'getSourceControl' | 'getRightsRevision' | 'requireCurrentRights'
  >,
  purpose: 'integrity' | 'read' | 'process' | 'internal_report',
  at: string,
) {
  const references: EnterpriseDataReference[] = []
  const bindings = []
  for (const pin of pins) {
    const binding = await services.getWorkloadBindingRevision(scope, pin.revisionId)
    if (!binding || binding.payloadHash !== pin.hash) throw new PlatformError('INTEGRITY_VIOLATION')
    bindings.push(binding)
    for (const ref of binding.evidence) {
      const context =
        ref.scope === 'public'
          ? { scope: 'public' as const }
          : { scope: 'organization' as const, ...scope }
      let fixed = null
      for (const allocation of binding.allocations) {
        fixed = await evidence.readFixedEvidenceBinding(
          { scope: 'organization', ...scope },
          ref.revisionId,
          ref.applicabilityRevisionId,
          allocation.serviceRevisionId,
        )
        if (fixed) break
      }
      if (!fixed || fixed.applicability.target.type !== 'business_service')
        throw new PlatformError('INTEGRITY_VIOLATION')
      const target = fixed.applicability.target
      if (
        !binding.allocations.some(
          (a) => a.serviceId === target.entityId && a.serviceRevisionId === target.revisionId,
        )
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      if (purpose !== 'integrity') {
        if (purpose === 'process')
          await evidence.requireCurrentRights(
            context,
            fixed.source.id,
            ['read', 'process', 'internal_report'],
            at,
          )
        else {
          const control = await evidence.getSourceControl(context, fixed.source.id)
          const rights = control?.currentRightsRevisionId
            ? await evidence.getRightsRevision(context, control.currentRightsRevisionId)
            : null
          if (
            !rights ||
            !decideEnterpriseSourceUse(rights, 'read', at).allowed ||
            !decideEnterpriseSourceUse(rights, purpose, at).allowed
          )
            throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
        }
        if (ref.scope === 'organization')
          references.push({
            kind: 'organization',
            organizationId: scope.organizationId,
            dataKind: enterpriseDataKindForSource(fixed.source.sourceKind),
          })
      }
    }
  }
  return { bindings, references }
}
