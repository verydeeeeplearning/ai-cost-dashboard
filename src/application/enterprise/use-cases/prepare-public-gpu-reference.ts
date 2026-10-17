import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseEvidenceCommandDependencies } from '../evidence-command'
import type { EnterpriseReadPorts } from '../ports/enterprise-unit-of-work'
import type { ObservationTransactionalPorts } from '../ports/observation-unit-of-work'
import { prepareElectricityEvidence } from '../prepare-electricity-evidence'
import type { PublicEconomicSourcePlan } from './prepare-public-economic-sources'
import type { Hasher } from '@/application/ports/hasher'

export const PUBLIC_GPU_REFERENCE_METHOD = 'aws-price-list-fixed-gpu-extract/1'
async function referenceId(hasher: Hasher, plan: PublicEconomicSourcePlan) {
  const h = await hasher.sha256Hex(
    canonicalJson({
      method: PUBLIC_GPU_REFERENCE_METHOD,
      revisionId: plan.revisionId,
      normalizedHash: plan.normalizedHash,
    }),
  )
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
}
export class PreparePublicGpuReference {
  constructor(
    private readonly deps: {
      evidence: EnterpriseEvidenceCommandDependencies
      plan: PublicEconomicSourcePlan
      document: Readonly<Record<string, unknown>>
      itemId: string
    },
  ) {}
  async evidenceId() {
    return referenceId(this.deps.evidence.hasher, this.deps.plan)
  }
  async readInSnapshot(
    c: RequestContext,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process' | 'internal_report' = 'read',
  ) {
    return PreparePublicGpuReference.readFixed(
      c,
      tx,
      { hasher: this.deps.evidence.hasher, plan: this.deps.plan, document: this.deps.document },
      purpose,
    )
  }
  static async readFixed(
    c: RequestContext,
    tx: EnterpriseReadPorts,
    deps: {
      hasher: Hasher
      plan: PublicEconomicSourcePlan
      document: Readonly<Record<string, unknown>>
    },
    purpose: 'read' | 'process' | 'internal_report' = 'read',
  ) {
    const context = { scope: 'public' as const },
      evidence = await tx.evidence.getEvidence(context, await referenceId(deps.hasher, deps.plan))
    if (!evidence) return null
    const source = await tx.evidence.getSourceRevision(context, evidence.sourceRevisionId),
      capture = await tx.evidence.getCapture(context, evidence.captureRevisionId)
    const text = canonicalJson(deps.document),
      hash = await deps.hasher.sha256Hex(text)
    if (
      evidence.method !== PUBLIC_GPU_REFERENCE_METHOD ||
      evidence.obtainedBy !== 'reported' ||
      evidence.measurementBoundary !==
        canonicalJson({
          revisionId: deps.plan.revisionId,
          normalizedHash: deps.plan.normalizedHash,
        }) ||
      source?.sourceSchemaVersion !== deps.plan.source.fields.sourceSchemaVersion ||
      source.sourceKind !== 'official_price' ||
      capture?.storage.kind !== 'native' ||
      capture.capture.rawBytesHash !== hash ||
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
    if (new TextDecoder('utf-8', { fatal: true }).decode(bytes) !== text)
      throw new PlatformError('INTEGRITY_VIOLATION')
    return { id: evidence.id, payloadHash: evidence.payloadHash, sourceRevisionId: source.id }
  }
  async captureInSnapshot(
    c: RequestContext,
    scope: EnterpriseScope,
    tx: ObservationTransactionalPorts,
  ) {
    const existing = await this.readInSnapshot(c, tx, 'process')
    if (existing) return existing
    const metadata = await tx.publicEconomicInputs?.readFixed({
      kind: 'gpu_price',
      revisionId: this.deps.plan.revisionId,
      itemId: this.deps.itemId,
      expectedNormalizedHash: this.deps.plan.normalizedHash,
    })
    if (!metadata) throw new PlatformError('INTEGRITY_VIOLATION')
    const text = canonicalJson(this.deps.document)
    await prepareElectricityEvidence(c, scope, tx, this.deps.evidence, {
      context: { scope: 'public' },
      evidenceId: await this.evidenceId(),
      bytes: new TextEncoder().encode(text),
      rawBytesHash: await this.deps.evidence.hasher.sha256Hex(text),
      source: metadata.sourceRevisionId
        ? { revisionId: metadata.sourceRevisionId }
        : {
            sourceId: this.deps.evidence.ids.next(),
            revisionId: this.deps.evidence.ids.next(),
            fields: this.deps.plan.source.fields,
            rights: this.deps.plan.rights,
          },
      mimeType: 'application/json',
      encoding: 'utf-8',
      reasonCode: 'FIXED_PUBLIC_GPU_REFERENCE_READY',
      fields: {
        obtainedBy: 'reported',
        method: PUBLIC_GPU_REFERENCE_METHOD,
        population: 'AWS:ap-northeast-1:EC2:P5:Linux:Shared:Used:OnDemand',
        measurementBoundary: canonicalJson({
          revisionId: this.deps.plan.revisionId,
          normalizedHash: this.deps.plan.normalizedHash,
        }),
        originalUnit: 'USD/instance-hour',
        completeness: 'partial',
        missingScope:
          '공식 CSV의 두 명시 가격행·구성 추출입니다. 원래 CSV hash와 출처를 보존하며 실제 고객 가격·재고·처리 용량·별도 원가는 미확인입니다.',
        referenceRevisionId: null,
        syntheticDependency: false,
      },
    })
    const result = await this.readInSnapshot(c, tx, 'process')
    if (!result) throw new PlatformError('INTEGRITY_VIOLATION')
    return result
  }
}
