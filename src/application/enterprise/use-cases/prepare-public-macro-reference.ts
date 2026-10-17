import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseEvidenceCommandDependencies } from '../evidence-command'
import type { EnterpriseReadPorts } from '../ports/enterprise-unit-of-work'
import type { ObservationTransactionalPorts } from '../ports/observation-unit-of-work'
import { PUBLIC_MACRO_METHOD, type PublicMacroReferencePolicy } from '../public-macro-reference'
import { prepareElectricityEvidence as prepareFixedSourceEvidence } from '../prepare-electricity-evidence'
import type { ReviseEnterpriseEvidenceInput } from './revise-evidence'
import type { EvidenceRightsReviewInput } from './review-source-rights'

export class PreparePublicMacroReference {
  constructor(
    private readonly deps: {
      evidence: EnterpriseEvidenceCommandDependencies
      policy: PublicMacroReferencePolicy
      raw: { read(): Promise<Uint8Array> }
      sourcePlan: {
        fields: ReviseEnterpriseEvidenceInput['fields']
        rights: EvidenceRightsReviewInput
      }
    },
  ) {}
  async evidenceId() {
    const h = await this.deps.evidence.hasher.sha256Hex(
      canonicalJson({
        method: PUBLIC_MACRO_METHOD,
        ...this.deps.policy.fixed,
        rawBytesHash: this.deps.policy.rawBytesHash,
      }),
    )
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
  }
  async readInSnapshot(
    c: RequestContext,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process' | 'internal_report' = 'read',
  ) {
    const context = { scope: 'public' as const }
    const evidence = await tx.evidence.getEvidence(context, await this.evidenceId())
    if (!evidence) return null
    const capture = await tx.evidence.getCapture(context, evidence.captureRevisionId),
      source = await tx.evidence.getSourceRevision(context, evidence.sourceRevisionId)
    if (
      evidence.method !== PUBLIC_MACRO_METHOD ||
      evidence.measurementBoundary !== canonicalJson(this.deps.policy.fixed) ||
      source?.sourceKind !== 'public_statistics' ||
      source.publisher !== '한국은행' ||
      source.sourceSchemaVersion !== this.deps.policy.sourceMarker ||
      capture?.storage.kind !== 'native' ||
      capture.capture.rawBytesHash !== this.deps.policy.rawBytesHash ||
      evidence.provenance.syntheticDependency
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    await tx.evidence.requireCurrentRights(
      context,
      source.id,
      ['read', purpose],
      c.now.toISOString(),
    )
    const bytes = await tx.evidence.readCaptureBytes(context, capture.id, c.now.toISOString())
    if (!bytes) throw new PlatformError('VALIDATION_BLOCKED', 'SOURCE_RAW_UNAVAILABLE')
    let raw: unknown
    try {
      raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    const data = raw as {
      StatisticSearch?: { list_total_count?: unknown; row?: readonly Record<string, unknown>[] }
    }
    const row = data.StatisticSearch?.row
    if (
      data.StatisticSearch?.list_total_count !== 1 ||
      !row ||
      row.length !== 1 ||
      row[0]?.STAT_CODE !== '722Y001' ||
      row[0]?.ITEM_CODE1 !== '0101000' ||
      row[0]?.TIME !== '20241128' ||
      row[0]?.UNIT_NAME !== '연%' ||
      row[0]?.DATA_VALUE !== this.deps.policy.reportedValue
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return {
      id: evidence.id,
      payloadHash: evidence.payloadHash,
      sourceRevisionId: evidence.sourceRevisionId,
    }
  }
  async captureInSnapshot(
    c: RequestContext,
    scope: EnterpriseScope,
    tx: ObservationTransactionalPorts,
  ) {
    const prior = await this.readInSnapshot(c, tx, 'process')
    if (prior) return prior
    if (!tx.publicEconomicInputs) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    const metadata = await tx.publicEconomicInputs.readFixed({
      kind: 'macro_series',
      ...this.deps.policy.fixed,
      expectedNormalizedHash: this.deps.policy.fixed.normalizedHash,
    })
    if (!metadata) throw new PlatformError('INTEGRITY_VIOLATION')
    const bytes = await this.deps.raw.read()
    await prepareFixedSourceEvidence(c, scope, tx, this.deps.evidence, {
      context: { scope: 'public' },
      evidenceId: await this.evidenceId(),
      bytes,
      rawBytesHash: this.deps.policy.rawBytesHash,
      source: metadata.sourceRevisionId
        ? { revisionId: metadata.sourceRevisionId }
        : {
            sourceId: this.deps.evidence.ids.next(),
            revisionId: this.deps.evidence.ids.next(),
            fields: this.deps.sourcePlan.fields,
            rights: this.deps.sourcePlan.rights,
          },
      mimeType: 'application/json',
      encoding: 'utf-8',
      reasonCode: 'FIXED_MACRO_REFERENCE_READY',
      fields: {
        obtainedBy: 'reported',
        method: PUBLIC_MACRO_METHOD,
        population: 'KR:policy-rate:722Y001:0101000',
        measurementBoundary: canonicalJson(this.deps.policy.fixed),
        originalUnit: 'annual_percent',
        completeness: 'partial',
        missingScope: '과거 기준금리1건, 현재금리·기업할인율·현금흐름 미확인',
        referenceRevisionId: null,
        syntheticDependency: false,
      },
    })
    const prepared = await this.readInSnapshot(c, tx, 'process')
    if (!prepared) throw new PlatformError('INTEGRITY_VIOLATION')
    return prepared
  }
}
