import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseEvidenceCommandDependencies } from '../evidence-command'
import type { ObservationTransactionalPorts } from '../ports/observation-unit-of-work'
import type { PublicEconomicReferenceRequest } from '../ports/public-economic-references'
import { prepareElectricityEvidence } from '../prepare-electricity-evidence'

const METHOD = 'fixed-public-api-numeric-reference/1'
/** 등록한 공개 가격의 선택 수치만 보존합니다. 원래 웹 문서 전체의 캡처로 표시하지 않습니다. */
export class PreparePublicApiPriceEvidence {
  constructor(private readonly evidence: EnterpriseEvidenceCommandDependencies) {}
  async prepare(
    c: RequestContext,
    scope: EnterpriseScope,
    reference: PublicEconomicReferenceRequest,
    tx: ObservationTransactionalPorts,
    allowCreate = true,
  ) {
    await tx.evidenceAccess.requireEvidenceWrite(c.actor, { scope: 'public' })
    if (reference.kind !== 'api_price' || !tx.publicEconomicInputs)
      throw new PlatformError('VALIDATION_REQUIRED')
    const metadata = await tx.publicEconomicInputs.readFixed(reference)
    const value = await tx.publicEconomicInputs.readInput(reference)
    if (!metadata || !metadata.sourceRevisionId || value?.kind !== 'api_price')
      throw new PlatformError('NOT_FOUND')
    if (
      metadata.kind !== 'api_price' ||
      metadata.sourceKind !== 'official_price' ||
      metadata.revisionId !== reference.revisionId ||
      metadata.itemId !== reference.itemId ||
      value.fixed.normalizedHash !== metadata.normalizedHash ||
      value.fixed.revisionId !== reference.revisionId ||
      value.fixed.itemId !== reference.itemId ||
      (reference.expectedNormalizedHash !== undefined &&
        reference.expectedNormalizedHash !== metadata.normalizedHash)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const context = { scope: 'public' as const }
    const source = await tx.evidence.getSourceRevision(context, metadata.sourceRevisionId)
    const control = await tx.evidence.getSourceControl(context, metadata.sourceRevisionId)
    if (
      !source ||
      !control ||
      source.sourceKind !== metadata.sourceKind ||
      source.sourceLocation !== metadata.sourceLocation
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
      format: 'ai-cost-dashboard/public-api-numeric-reference',
      version: 1,
      fixed: value.fixed,
      price: value.price,
      assumption: value.assumption,
      originalPageBytesPreserved: false,
    }
    const text = canonicalJson(body),
      rawBytesHash = await this.evidence.hasher.sha256Hex(text)
    const hex = await this.evidence.hasher.sha256Hex(`${METHOD}:${canonicalJson(value.fixed)}`)
    const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`
    const boundary = canonicalJson({
      fixed: value.fixed,
      sourceLocation: metadata.sourceLocation,
      observedAt: value.assumption.observedAt,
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
        !capture ||
        capture.storage.kind !== 'native' ||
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
    const recorded = await prepareElectricityEvidence(c, scope, tx, this.evidence, {
      context,
      evidenceId: id,
      bytes: new TextEncoder().encode(text),
      rawBytesHash,
      source: { revisionId: source.id },
      fields: {
        obtainedBy: 'reported',
        method: METHOD,
        population: value.price.modelId,
        measurementBoundary: boundary,
        originalUnit: 'USD/1M tokens',
        completeness: 'partial',
        missingScope: value.assumption.excludedCostComponents.join('; '),
        referenceRevisionId: null,
        syntheticDependency: false,
      },
      mimeType: 'application/json',
      encoding: 'utf-8',
      reasonCode: 'FIXED_PUBLIC_API_NUMERIC_REFERENCE_READY',
    })
    return {
      id: recorded.id,
      payloadHash: recorded.payloadHash,
      sourceRevisionId: source.id,
      reference: value.fixed,
      originalPageBytesPreserved: false as const,
    }
  }
}
