import type { Hasher } from '@/application/ports/hasher'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { assertSameEnterpriseScope, type EnterpriseScope } from '@/domain/enterprise/context'
import {
  assertEvidenceContext,
  assertSameEvidenceContext,
} from '@/domain/enterprise/evidence-source'
import {
  assertWorkloadResultBinding,
  type WorkloadResultBinding,
} from '@/domain/enterprise/workload-result-binding'
import { decideEnterpriseSourceUse } from '@/domain/enterprise/source-rights'
import type { EnterpriseDataReference } from './access'
import type { EnterpriseReadPorts } from './ports/enterprise-unit-of-work'
import { decisionFactDataReferences } from './decision-fact-access'
import { decisionEvidenceDataKind } from './decision-target-access'
import { hashWorkloadResultTarget } from './registered-workload-result'

/** 새 처리와 과거 읽기를 구분하며 파생 품질에도 원래 자료의 현재 권한을 적용합니다. */
export async function requireWorkloadResultBindingAccess(
  tx: EnterpriseReadPorts,
  context: RequestContext,
  scope: EnterpriseScope,
  bindings: readonly WorkloadResultBinding[],
  purpose: 'read' | 'process',
  hasher: Hasher,
): Promise<readonly EnterpriseDataReference[]> {
  if (bindings.length === 0) return []
  const access = {
    actor: context.actor,
    organizationId: scope.organizationId,
    action: 'enterprise.read' as const,
  }
  await tx.currentAccess.requireReadAccess(access)
  const references: EnterpriseDataReference[] = []
  for (const binding of bindings) {
    assertWorkloadResultBinding(binding, scope)
    if ((await hashWorkloadResultTarget(hasher, binding.target)) !== binding.targetHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
    const source = await tx.evidence.getSourceRevision(
      binding.sourceContext,
      binding.sourceRevisionId,
    )
    if (!source || source.id !== binding.sourceRevisionId) throw new PlatformError('NOT_FOUND')
    assertEvidenceContext(source.context, source.sourceKind)
    assertSameEvidenceContext(source.context, binding.sourceContext)
    let refs: readonly EnterpriseDataReference[]
    if (binding.result.kind === 'dataset') {
      refs = [
        { kind: 'organization', organizationId: scope.organizationId, dataKind: 'measurement' },
      ]
      await tx.currentAccess.requireReadAccess({ ...access, references: refs })
      const dataset = await tx.measurements.getDatasetRevision(scope, binding.result.revisionId)
      if (
        !dataset ||
        dataset.payloadHash !== binding.result.payloadHash ||
        dataset.sourceHash !== binding.sourceHash ||
        dataset.definitionRevisionId !== binding.definitionRevisionId ||
        dataset.serviceId !== binding.serviceId ||
        dataset.provenance.sourceKind !== source.sourceKind
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      assertSameEnterpriseScope(scope, dataset)
      const metadataHash = dataset.workloadResultMetadata
        ? await hasher.sha256Hex(canonicalJson(dataset.workloadResultMetadata))
        : null
      if (
        binding.applicability === 'direct' &&
        (!dataset.workloadResultMetadata ||
          (await hashWorkloadResultTarget(hasher, dataset.workloadResultMetadata)) !==
            binding.targetHash)
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const record = await tx.measurements.getImport(scope, dataset.sourceImportId)
      if (
        !record ||
        record.sourceRevisionId !== binding.sourceRevisionId ||
        record.sourceHash !== dataset.sourceHash ||
        metadataHash !== binding.metadataHash ||
        canonicalJson(record.workloadResultMetadata ?? null) !==
          canonicalJson(dataset.workloadResultMetadata ?? null)
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
    } else if (binding.result.kind === 'fact') {
      const key = binding.result
      const captured = await tx.facts?.getFact(scope, key.sourceId, {
        sourceRecordKey: key.sourceRecordKey,
        sourceRevision: key.sourceRevision,
      })
      if (
        !captured ||
        captured.id !== key.revisionId ||
        captured.fact.payloadHash !== key.payloadHash ||
        captured.fact.sourceKind !== source.sourceKind ||
        key.payloadHash !== binding.sourceHash ||
        binding.metadataHash !== null
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      assertSameEnterpriseScope(scope, captured.fact)
      refs = decisionFactDataReferences(scope, [captured.fact.kind])
      await tx.currentAccess.requireReadAccess({ ...access, references: refs })
    } else {
      const evidence = await tx.evidence.getEvidence(source.context, binding.result.revisionId)
      if (
        !evidence ||
        evidence.payloadHash !== binding.result.payloadHash ||
        evidence.sourceRevisionId !== source.id ||
        evidence.provenance.sourceKind !== source.sourceKind ||
        evidence.payloadHash !== binding.sourceHash ||
        binding.metadataHash !== null
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      assertSameEvidenceContext(evidence.context, source.context)
      refs =
        source.context.scope === 'public'
          ? [{ kind: 'public' }]
          : [
              {
                kind: 'organization',
                organizationId: scope.organizationId,
                dataKind: decisionEvidenceDataKind(source.sourceKind),
              },
            ]
      await tx.currentAccess.requireReadAccess({ ...access, references: refs })
    }
    const uses =
      purpose === 'process'
        ? (['read', 'process', 'internal_report'] as const)
        : (['read'] as const)
    const currentRights = await tx.evidence.requireCurrentRights(
      source.context,
      source.id,
      uses,
      context.now.toISOString(),
    )
    if (
      currentRights.sourceRevisionId !== source.id ||
      currentRights.sourceKind !== source.sourceKind
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (
      !uses.every(
        (use) => decideEnterpriseSourceUse(currentRights, use, context.now.toISOString()).allowed,
      )
    )
      throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    references.push(...refs)
  }
  return [...new Map(references.map((ref) => [canonicalJson(ref), ref])).values()]
}
