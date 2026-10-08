import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import type { TcaFixedEvidence } from './fixed-evidence'
import type { TcaEvidenceBindingManifest } from './documents'
async function requireHash(revision: { readonly payloadHash: string }, hasher: Hasher) {
  const wire = JSON.parse(JSON.stringify(revision)) as Record<string, unknown>
  delete wire.payloadHash
  if ((await hasher.sha256Hex(canonicalJson(wire))) !== revision.payloadHash)
    throw new PlatformError('INTEGRITY_VIOLATION')
}
export async function evidenceManifestForLines(
  boundary: CostBoundaryRevision,
  lines: readonly CostLineRevision[],
  fixedBindings: readonly TcaFixedEvidence[],
  hasher: Hasher,
): Promise<readonly TcaEvidenceBindingManifest[]> {
  const evidenceBindings: TcaEvidenceBindingManifest[] = []
  const used = new Set<TcaFixedEvidence>()
  for (const line of lines)
    for (const ref of line.evidence) {
      const matches = fixedBindings.filter(
        (fixed) =>
          fixed.lineRevisionId === line.id && canonicalJson(fixed.ref) === canonicalJson(ref),
      )
      if (matches.length !== 1) throw new PlatformError('INTEGRITY_VIOLATION')
      const fixed = matches[0]!
      if (used.has(fixed)) throw new PlatformError('INTEGRITY_VIOLATION')
      used.add(fixed)
      const { source, capture, evidence, rights, applicability } = fixed.binding
      const processingRights = fixed.processingRights ?? rights
      if (
        evidence.id !== ref.revisionId ||
        applicability.id !== ref.applicabilityRevisionId ||
        evidence.sourceRevisionId !== source.id ||
        capture.sourceRevisionId !== source.id ||
        evidence.captureRevisionId !== capture.id ||
        evidence.rightsRevisionId !== rights.id ||
        capture.rightsRevisionId !== rights.id ||
        applicability.evidenceRevisionId !== evidence.id ||
        processingRights.sourceRevisionId !== source.id ||
        processingRights.sourceKind !== source.sourceKind ||
        source.sourceKind !== ref.dataType ||
        evidence.context.scope !== ref.scope ||
        applicability.target.type !== 'business_service' ||
        boundary.target.type !== 'service' ||
        applicability.target.entityId !== boundary.target.serviceId ||
        applicability.target.revisionId !== boundary.target.serviceRevisionId ||
        applicability.status === 'not_applicable'
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      for (const node of [source, capture, evidence, rights, processingRights, applicability])
        await requireHash(node, hasher)
      const node = (revision: { readonly id: string; readonly payloadHash: string }) => ({
        id: revision.id,
        hash: revision.payloadHash,
      })
      evidenceBindings.push({
        lineRevisionId: line.id,
        ref,
        source: { ...node(source), schemaVersion: source.sourceSchemaVersion },
        capture: {
          ...node(capture),
          mode: capture.capture.mode,
          rawBytesHash: capture.capture.rawBytesHash,
          capturedAt: capture.capture.capturedAt,
        },
        evidence: { ...node(evidence), referenceRevisionId: evidence.referenceRevisionId },
        captureRights: node(rights),
        processingRights: node(processingRights),
        applicability: node(applicability),
      })
    }
  if (used.size !== fixedBindings.length) throw new PlatformError('INTEGRITY_VIOLATION')
  return evidenceBindings
}
