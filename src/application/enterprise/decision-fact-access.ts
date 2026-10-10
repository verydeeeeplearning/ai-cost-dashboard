import type { DecisionFactKind } from '@/domain/enterprise/decision-fact'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseDataKind, EnterpriseDataReference } from './access'

const dataKinds: Record<DecisionFactKind, EnterpriseDataKind> = {
  usage: 'measurement',
  billing: 'billing',
  outcome: 'measurement',
  labor: 'measurement',
  resource: 'billing',
  contract: 'commercial_contract',
  budget: 'billing',
  execution: 'measurement',
  revenue: 'value',
}

export function decisionFactDataReferences(
  scope: EnterpriseScope,
  kinds: readonly DecisionFactKind[],
): readonly EnterpriseDataReference[] {
  return [...new Set(kinds.map((kind) => dataKinds[kind]))].map((dataKind) => ({
    kind: 'organization',
    organizationId: scope.organizationId,
    dataKind,
  }))
}
