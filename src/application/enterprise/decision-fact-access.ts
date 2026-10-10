import type { DecisionFactKind } from '@/domain/enterprise/decision-fact'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseDataKind, EnterpriseDataReference } from './access'
import { authorize, type Actor } from '@/domain/platform/access/authorize'
import type { Permission } from '@/domain/platform/access/permissions'
import { PlatformError } from '@/application/platform/platform-errors'

const collectionPermissions: Record<DecisionFactKind, Permission> = {
  usage: 'measurement.manage',
  billing: 'billing.manage',
  outcome: 'measurement.manage',
  labor: 'measurement.manage',
  resource: 'resource.manage',
  contract: 'commercial_contract.manage',
  budget: 'portfolio.write',
  execution: 'measurement.manage',
  revenue: 'value.write',
}

export function requireDecisionFactCollectionPermissions(
  actor: Actor,
  scope: EnterpriseScope,
  kinds: readonly DecisionFactKind[],
) {
  for (const permission of new Set(kinds.map((kind) => collectionPermissions[kind])))
    if (
      !authorize(actor, permission, { kind: 'organization', organizationId: scope.organizationId })
        .allowed
    )
      throw new PlatformError('FORBIDDEN')
}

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
