import type { EnterpriseScope, EnterprisePeriod } from '@/domain/enterprise/context'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type {
  ObservationReadPorts,
  ObservationTransactionalPorts,
} from '../ports/observation-unit-of-work'
import type { EnterpriseEvidenceCommandDependencies } from '../evidence-command'
import type { PreparedSyntheticCommercialFeed } from '../prepared-commercial-feed'
import { prepareSyntheticCommercialFeed } from './prepare-synthetic-commercial-feed'
import { enterpriseRevisionHash } from '../revision-hash'

export interface SyntheticCommercialPin {
  readonly scope: EnterpriseScope
  readonly serviceId: string
  readonly definitionRevisionId: string
  readonly period: EnterprisePeriod
  readonly unit: PreparedSyntheticCommercialFeed['unit']
}
/** 선택 사건과 별개로 같은 고정 commercial 범위는 하나의 불변 mapping을 공유합니다. */
export class ManageSyntheticCommercialBinding {
  constructor(private readonly deps: EnterpriseEvidenceCommandDependencies) {}
  private async identity(input: SyntheticCommercialPin) {
    const pin = canonicalJson({
      ...input.scope,
      serviceId: input.serviceId,
      definitionRevisionId: input.definitionRevisionId,
      period: input.period,
      unit: input.unit,
    })
    const id = async (label: string) => {
      const h = await this.deps.hasher.sha256Hex(
        `synthetic-company-commercial-binding/1:${pin}:${label}`,
      )
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
    }
    return {
      sourceEntityId: await id('source'),
      sourceRevisionId: await id('source-revision'),
      mappingRevisionId: await id('mapping'),
    }
  }
  async read(
    c: RequestContext,
    input: SyntheticCommercialPin,
    tx: ObservationReadPorts,
    process = false,
  ): Promise<PreparedSyntheticCommercialFeed | null> {
    if (input.scope.dataMode !== 'demo') return null
    const identity = await this.identity(input),
      context = { scope: 'organization' as const, ...input.scope },
      sourceIdentity = await tx.evidence.getSource(context, identity.sourceEntityId)
    if (!sourceIdentity) return null
    const source = await tx.evidence.getSourceRevision(context, identity.sourceRevisionId),
      mapping = await tx.evidence.getEvidence(context, identity.mappingRevisionId),
      control = await tx.evidence.getSourceControl(context, identity.sourceRevisionId)
    if (
      !source ||
      !mapping ||
      sourceIdentity.currentRevisionId !== source.id ||
      sourceIdentity.generation !== 1 ||
      source.sourceKind !== 'synthetic_fixture' ||
      source.sourceSchemaVersion !== 'commercial-revenue-json-identity/1' ||
      mapping.sourceRevisionId !== source.id ||
      mapping.method !== 'commercial-revenue-json-identity/1' ||
      mapping.population !== input.serviceId ||
      mapping.originalUnit !== input.unit ||
      mapping.measurementBoundary !==
        canonicalJson({ definitionRevisionId: input.definitionRevisionId, period: input.period }) ||
      !mapping.provenance.syntheticDependency
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (control?.state !== 'available') throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    await tx.evidence.requireCurrentRights(
      context,
      source.id,
      process ? ['read', 'store', 'process', 'internal_report'] : ['read'],
      c.now.toISOString(),
    )
    const capture = await tx.evidence.getCapture(context, mapping.captureRevisionId),
      bytes = await tx.evidence.readCaptureBytes(
        context,
        mapping.captureRevisionId,
        c.now.toISOString(),
      )
    if (
      !capture ||
      !bytes ||
      capture.storage.kind !== 'native' ||
      capture.sourceRevisionId !== source.id
    )
      throw new PlatformError('VALIDATION_BLOCKED', 'SOURCE_RAW_UNAVAILABLE')
    if (
      (await enterpriseRevisionHash(source, this.deps.hasher)) !== source.payloadHash ||
      (await enterpriseRevisionHash(mapping, this.deps.hasher)) !== mapping.payloadHash ||
      (await enterpriseRevisionHash(capture, this.deps.hasher)) !== capture.payloadHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    let text: string, raw: unknown
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      raw = JSON.parse(text)
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    const expected = {
      ...input.scope,
      serviceId: input.serviceId,
      definitionRevisionId: input.definitionRevisionId,
      period: input.period,
      unit: input.unit,
      mappingPurpose: 'commercial-revenue-json-identity/1' as const,
    }
    if (
      canonicalJson(raw) !== canonicalJson(expected) ||
      (await this.deps.hasher.sha256Hex(text)) !== capture.capture.rawBytesHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const definition = await tx.measurements.getOutcomeDefinition(
      input.scope,
      input.definitionRevisionId,
    )
    if (
      !definition ||
      definition.serviceId !== input.serviceId ||
      canonicalJson(definition.period) !== canonicalJson(input.period)
    )
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    return {
      ...expected,
      dataMode: 'demo',
      sourceRevisionId: source.id,
      mappingRevisionId: mapping.id,
      mappingHash: mapping.payloadHash,
    }
  }
  async prepare(
    c: RequestContext,
    input: SyntheticCommercialPin,
    tx: ObservationTransactionalPorts,
  ) {
    if (!tx.syntheticCompanyRegistry || input.scope.dataMode !== 'demo')
      throw new PlatformError('VALIDATION_BLOCKED')
    const identity = await this.identity(input)
    await tx.syntheticCompanyRegistry.lock(input.scope, identity.sourceEntityId)
    const stored = await this.read(c, input, tx, true)
    if (stored) return stored
    return prepareSyntheticCommercialFeed(
      { ...this.deps, clock: { now: () => c.now.toISOString() } },
      c,
      input,
      tx,
      identity,
    )
  }
}
