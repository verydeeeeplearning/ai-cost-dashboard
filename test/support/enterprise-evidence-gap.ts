import { vi } from 'vitest'
import type { EnterpriseLineageNode } from '@/domain/enterprise/lineage'
import type { EnterpriseEvidenceRef } from '@/domain/enterprise/context'
import type { EnterpriseEvidenceLineageReader } from '@/application/enterprise/ports/evidence-lineage-reader'
import type { EnterpriseCurrentReadAccessReader } from '@/application/enterprise/ports/current-access-reader'
import type { EnterpriseCurrentRightsReader } from '@/application/enterprise/ports/evidence-repository'
import { ResolveEnterpriseInputManifest } from '@/application/enterprise/resolve-input-manifest'
import { evidenceId, evidenceRights, EVIDENCE_TIME } from './enterprise-evidence'
import { ORG_ID, USER_ID } from './platform-db'

export const gapScope = { organizationId: ORG_ID, dataMode: 'customer' as const }
export const gapActor = {
  kind: 'user' as const,
  userId: USER_ID,
  verifiedEmail: null,
  memberships: [{ organizationId: ORG_ID, roles: ['admin' as const] }],
  platformRoles: [],
}
export function gapNode(index = 8500): EnterpriseLineageNode {
  const ref: EnterpriseEvidenceRef = {
    scope: 'organization',
    ...gapScope,
    dataType: 'telemetry',
    revisionId: evidenceId(index),
    applicabilityRevisionId: evidenceId(index + 1000),
  }
  return {
    ref,
    stage: 'source',
    payloadHash: 'a'.repeat(64),
    applicabilityHash: 'b'.repeat(64),
    provenance: { sourceKind: 'telemetry', syntheticDependency: true },
    rights: [{ ...evidenceRights, sourceRevisionId: ref.revisionId }],
    dependencies: [],
  }
}
export function gapManifest(nodes: EnterpriseLineageNode[] = [gapNode()]) {
  const lineage = {
    getNode: vi.fn<EnterpriseEvidenceLineageReader['getNode']>(
      async (ref) => nodes.find((n) => n.ref.revisionId === ref.revisionId) ?? null,
    ),
  }
  const currentAccess = {
    requireReadAccess: vi.fn<EnterpriseCurrentReadAccessReader['requireReadAccess']>(
      async () => gapActor,
    ),
  }
  const currentRights = {
    requireCurrentRights: vi.fn<EnterpriseCurrentRightsReader['requireCurrentRights']>(
      async () => evidenceRights,
    ),
  }
  const resolver = new ResolveEnterpriseInputManifest({
    lineage,
    currentAccess,
    currentRights,
    clock: { now: () => EVIDENCE_TIME },
  })
  return { resolver, lineage, currentAccess, currentRights }
}
export function gapField(node = gapNode(), field = 'cost.cash') {
  return {
    field,
    root: node.ref,
    payloadHash: node.payloadHash,
    applicabilityHash: node.applicabilityHash,
  }
}
