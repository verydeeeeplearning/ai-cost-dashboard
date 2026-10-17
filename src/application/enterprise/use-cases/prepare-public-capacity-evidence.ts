import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseEvidenceCommandDependencies } from '../evidence-command'
import type { ObservationTransactionalPorts } from '../ports/observation-unit-of-work'
import type { PublicEconomicReferenceRequest } from '../ports/public-economic-references'
import { prepareElectricityEvidence } from '../prepare-electricity-evidence'

const METHOD = 'fixed-public-capacity-numeric-reference/1'
/** 선택한 수치를 기존 근거 저장 명령으로 보존합니다. 웹 페이지 전체의 캡처와 구분합니다. */
export class PreparePublicCapacityEvidence {
  constructor(private readonly evidence: EnterpriseEvidenceCommandDependencies) {}
  async prepare(
    c: RequestContext,
    scope: EnterpriseScope,
    reference: PublicEconomicReferenceRequest,
    tx: ObservationTransactionalPorts,
    allowCreate = true,
  ) {
    await tx.evidenceAccess.requireEvidenceWrite(c.actor, { scope: 'public' })
    if (
      !['benchmark', 'gpu_price'].includes(reference.kind) ||
      !reference.expectedNormalizedHash ||
      !tx.publicEconomicInputs
    )
      throw new PlatformError('VALIDATION_REQUIRED')
    const metadata = await tx.publicEconomicInputs.readFixed(reference),
      value = await tx.publicEconomicInputs.readInput(reference)
    if (!metadata?.sourceRevisionId || !value) throw new PlatformError('NOT_FOUND')
    if (
      metadata.kind !== reference.kind ||
      value.kind !== reference.kind ||
      metadata.normalizedHash !== reference.expectedNormalizedHash ||
      value.fixed.normalizedHash !== metadata.normalizedHash ||
      value.fixed.revisionId !== metadata.revisionId ||
      value.fixed.itemId !== metadata.itemId
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const context = { scope: 'public' as const }
    const source = await tx.evidence.getSourceRevision(context, metadata.sourceRevisionId),
      control = await tx.evidence.getSourceControl(context, metadata.sourceRevisionId)
    if (
      !source ||
      !control ||
      source.sourceKind !== metadata.sourceKind ||
      source.sourceLocation !== metadata.sourceLocation ||
      source.publisher !== metadata.publisher
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (control.state !== 'available') throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    await tx.evidence.requireCurrentRights(
      context,
      source.id,
      ['read', 'store', 'process', 'internal_report'],
      c.now.toISOString(),
    )
    const body = {
      format: 'ai-cost-dashboard/public-capacity-numeric-reference',
      version: 1,
      fixed: value.fixed,
      metadata,
      value,
      originalPageBytesPreserved: false,
    }
    const text = canonicalJson(body),
      rawBytesHash = await this.evidence.hasher.sha256Hex(text)
    const hex = await this.evidence.hasher.sha256Hex(`${METHOD}:${canonicalJson(value.fixed)}`)
    const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`
    const boundary = canonicalJson({
      fixed: value.fixed,
      sourceLocation: metadata.sourceLocation,
      originalPageBytesPreserved: false,
    })
    const prior = await tx.evidence.getEvidence(context, id)
    if (prior) {
      const capture = await tx.evidence.getCapture(context, prior.captureRevisionId)
      if (
        prior.sourceRevisionId !== source.id ||
        prior.method !== METHOD ||
        prior.obtainedBy !== 'reported' ||
        prior.provenance.syntheticDependency ||
        prior.measurementBoundary !== boundary ||
        capture?.storage.kind !== 'native' ||
        capture.capture.rawBytesHash !== rawBytesHash
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const bytes = await tx.evidence.readCaptureBytes(context, capture.id, c.now.toISOString())
      if (!bytes || new TextDecoder('utf-8', { fatal: true }).decode(bytes) !== text)
        throw new PlatformError('INTEGRITY_VIOLATION')
      return {
        id: prior.id,
        payloadHash: prior.payloadHash,
        sourceRevisionId: source.id,
        reference: value.fixed,
        originalPageBytesPreserved: false as const,
      }
    }
    if (!allowCreate) throw new PlatformError('INTEGRITY_VIOLATION')
    const record = await prepareElectricityEvidence(c, scope, tx, this.evidence, {
      context,
      evidenceId: id,
      bytes: new TextEncoder().encode(text),
      rawBytesHash,
      source: { revisionId: source.id },
      fields: {
        obtainedBy: 'reported',
        method: METHOD,
        population: metadata.conditions.model ?? metadata.conditions.hardwareId ?? metadata.itemId,
        measurementBoundary: boundary,
        originalUnit: metadata.unit,
        completeness: 'partial',
        missingScope: metadata.missingScope.join('; '),
        referenceRevisionId: null,
        syntheticDependency: false,
      },
      mimeType: 'application/json',
      encoding: 'utf-8',
      reasonCode: 'FIXED_PUBLIC_CAPACITY_REFERENCE_READY',
    })
    return {
      id: record.id,
      payloadHash: record.payloadHash,
      sourceRevisionId: source.id,
      reference: value.fixed,
      originalPageBytesPreserved: false as const,
    }
  }
}
