import type { EnterpriseDataReference } from './access'
import type { EnterpriseSourceKind, EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseEvidenceContext } from '@/domain/enterprise/evidence-source'
export function enterpriseEvidenceDataReference(
  context: EnterpriseEvidenceContext,
  sourceKind: EnterpriseSourceKind,
): EnterpriseDataReference {
  if (context.scope === 'public') return { kind: 'public' }
  const dataKind =
    sourceKind === 'organization_invoice'
      ? 'billing'
      : sourceKind === 'commercial_contract'
        ? 'commercial_contract'
        : ['telemetry', 'labor_record'].includes(sourceKind)
          ? 'measurement'
          : 'organization_reference'
  return { kind: 'organization', organizationId: context.organizationId, dataKind }
}
export function evidenceOrganizationContext(scope: EnterpriseScope): EnterpriseEvidenceContext {
  return { scope: 'organization', organizationId: scope.organizationId, dataMode: scope.dataMode }
}
