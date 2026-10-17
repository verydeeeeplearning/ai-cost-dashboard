import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseEvidenceCommandDependencies } from '../evidence-command'
import type { EnterpriseReadPorts } from '../ports/enterprise-unit-of-work'
import type { ObservationTransactionalPorts } from '../ports/observation-unit-of-work'
import type { PublicEconomicSourcePlan } from './prepare-public-economic-sources'
import { prepareElectricityEvidence } from '../prepare-electricity-evidence'
import type { Hasher } from '@/application/ports/hasher'

export const PUBLIC_FIXED_FX_METHOD = 'fixed-public-ecb-cross-reference/1'
export async function fixedPublicFxEvidenceId(hasher: Hasher, normalizedHash: string) {
  const h = await hasher.sha256Hex(`${PUBLIC_FIXED_FX_METHOD}:${normalizedHash}`)
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
}
export class PreparePublicFxReference {
  constructor(
    private readonly deps: {
      evidence: EnterpriseEvidenceCommandDependencies
      plan: PublicEconomicSourcePlan
      body: Readonly<Record<string, unknown>>
    },
  ) {}
  async id() {
    return fixedPublicFxEvidenceId(this.deps.evidence.hasher, this.deps.plan.normalizedHash)
  }
  async read(
    c: RequestContext,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process' | 'internal_report' = 'read',
  ) {
    return PreparePublicFxReference.readFixed(
      c,
      tx,
      { hasher: this.deps.evidence.hasher, plan: this.deps.plan, body: this.deps.body },
      purpose,
    )
  }
  static async readFixed(
    c: RequestContext,
    tx: EnterpriseReadPorts,
    deps: {
      hasher: Hasher
      plan: PublicEconomicSourcePlan
      body: Readonly<Record<string, unknown>>
    },
    purpose: 'read' | 'process' | 'internal_report' = 'read',
  ) {
    const context = { scope: 'public' as const },
      evidence = await tx.evidence.getEvidence(
        context,
        await fixedPublicFxEvidenceId(deps.hasher, deps.plan.normalizedHash),
      )
    if (!evidence) return null
    const source = await tx.evidence.getSourceRevision(context, evidence.sourceRevisionId),
      capture = await tx.evidence.getCapture(context, evidence.captureRevisionId),
      text = canonicalJson(deps.body)
    if (
      !source ||
      !capture ||
      evidence.method !== PUBLIC_FIXED_FX_METHOD ||
      evidence.obtainedBy !== 'reported' ||
      source.sourceSchemaVersion !== deps.plan.source.fields.sourceSchemaVersion ||
      source.sourceKind !== 'public_statistics' ||
      evidence.provenance.syntheticDependency ||
      capture.storage.kind !== 'native' ||
      capture.capture.rawBytesHash !== (await deps.hasher.sha256Hex(text)) ||
      evidence.measurementBoundary !==
        canonicalJson({
          revisionId: deps.plan.revisionId,
          normalizedHash: deps.plan.normalizedHash,
          rounding: 'decimal-12-half-even',
        })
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
    return {
      id: evidence.id,
      payloadHash: evidence.payloadHash,
      normalizedHash: deps.plan.normalizedHash,
    }
  }
  async prepare(c: RequestContext, scope: EnterpriseScope, tx: ObservationTransactionalPorts) {
    const existing = await this.read(c, tx, 'process')
    if (existing) return existing
    const metadata = await tx.publicEconomicInputs?.readFixed({
      kind: 'exchange_rate',
      revisionId: this.deps.plan.revisionId,
      itemId: 'USD-KRW',
      expectedNormalizedHash: this.deps.plan.normalizedHash,
    })
    if (!metadata) throw new PlatformError('INTEGRITY_VIOLATION')
    const text = canonicalJson(this.deps.body)
    await prepareElectricityEvidence(c, scope, tx, this.deps.evidence, {
      context: { scope: 'public' },
      evidenceId: await this.id(),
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
      reasonCode: 'FIXED_PUBLIC_FX_REFERENCE_READY',
      fields: {
        obtainedBy: 'reported',
        method: PUBLIC_FIXED_FX_METHOD,
        population: `ECB:EUR:USD:KRW:${metadata.timestamps.observedAt!.replaceAll('-', '')}`,
        measurementBoundary: canonicalJson({
          revisionId: this.deps.plan.revisionId,
          normalizedHash: this.deps.plan.normalizedHash,
          rounding: 'decimal-12-half-even',
        }),
        originalUnit: 'KRW/USD',
        completeness: 'partial',
        missingScope: '원래 EUR 인용의 교차 참고값이며 실제 거래·수수료·미래 환율은 미확인입니다.',
        referenceRevisionId: null,
        syntheticDependency: false,
      },
    })
    const result = await this.read(c, tx, 'process')
    if (!result) throw new PlatformError('INTEGRITY_VIOLATION')
    return result
  }
}
