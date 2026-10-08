import type { Clock } from '@/application/ports/clock'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { Hasher } from '@/application/ports/hasher'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EvidenceRetentionPolicy } from '@/domain/enterprise/evidence-retention'
import type {
  EvidenceRetentionUnitOfWork,
  EvidenceRetentionWritePorts,
} from '../ports/evidence-retention'
import type { EnterpriseCurrentReadAccessReader } from '../ports/current-access-reader'
import type { EnterpriseDataKind, EnterpriseDataReference } from '../access'
export interface EvidenceRetentionDependencies {
  readonly unitOfWork: EvidenceRetentionUnitOfWork
  readonly currentAccess: EnterpriseCurrentReadAccessReader
  readonly clock: Clock
  readonly ids: IdGenerator
  readonly hasher: Hasher
}
export class ManageEvidenceRetention {
  constructor(private readonly deps: EvidenceRetentionDependencies) {}
  async authorize(
    context: RequestContext,
    scope: EnterpriseScope,
    tx: EvidenceRetentionWritePorts,
  ) {
    if (scope.dataMode !== 'demo') throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    return tx.evidenceAccess.requireEvidenceWrite(context.actor, {
      scope: 'organization',
      ...scope,
    })
  }
  async setPolicy(
    context: RequestContext,
    scope: EnterpriseScope,
    captureId: string,
    input: { expiresAt: string; hold: boolean; reasonCode: string; expectedGeneration: number },
    tx: EvidenceRetentionWritePorts,
  ) {
    const actor = await this.authorize(context, scope, tx)
    const capture = await tx.evidence.getCapture({ scope: 'organization', ...scope }, captureId)
    if (!capture) throw new PlatformError('NOT_FOUND')
    const previous = await tx.retention.currentPolicy(scope, captureId),
      metadata = await tx.retention.captureMetadata(scope, captureId)
    const value: EvidenceRetentionPolicy = {
      ...scope,
      format: 'ai-cost-dashboard/evidence-retention-policy',
      version: 1,
      id: this.deps.ids.next(),
      captureRevisionId: captureId,
      captureHash: metadata.captureHash,
      blobId: metadata.blobId,
      rawBytesHash: metadata.rawBytesHash,
      byteLength: metadata.byteLength,
      revisionNo: (previous?.revisionNo ?? 0) + 1,
      parentRevisionId: previous?.id ?? null,
      expiresAt: input.expiresAt,
      hold: input.hold,
      reasonCode: input.reasonCode,
      createdAt: this.deps.clock.now(),
      createdBy: actor.userId,
      payloadHash: '0'.repeat(64),
    }
    const document = Object.fromEntries(
      Object.entries(value).filter(([key]) => key !== 'payloadHash'),
    )
    const fixed = {
      ...value,
      payloadHash: await this.deps.hasher.sha256Hex(canonicalJson(document)),
    }
    await tx.retention.savePolicy(fixed, input.expectedGeneration)
    await this.audit(context, tx, {
      organizationId: scope.organizationId,
      action: 'enterprise.evidence.retention_revised',
      targetId: captureId,
      beforeRevisionId: previous?.id ?? null,
      afterRevisionId: fixed.id,
      details: { revisionId: fixed.id, generation: fixed.revisionNo, dataMode: scope.dataMode },
    })
    return fixed
  }
  async expire(
    context: RequestContext,
    scope: EnterpriseScope,
    captureId: string,
    expectedPolicyRevisionId: string,
    tx: EvidenceRetentionWritePorts,
  ) {
    const actor = await this.authorize(context, scope, tx)
    const policy = await tx.retention.currentPolicy(scope, captureId)
    if (!policy) throw new PlatformError('VALIDATION_REQUIRED')
    if (policy.id !== expectedPolicyRevisionId) throw new PlatformError('REVISION_CONFLICT')
    const metadata = await tx.retention.captureMetadata(scope, captureId),
      id = this.deps.ids.next()
    const event = await tx.retention.expire(
      scope,
      metadata.blobId,
      id,
      this.deps.clock.now(),
      actor.userId,
    )
    if (event.id === id)
      await this.audit(context, tx, {
        organizationId: scope.organizationId,
        action: 'enterprise.evidence.raw_expired',
        targetId: event.blobId,
        beforeRevisionId: null,
        afterRevisionId: event.id,
        details: {
          revisionId: event.id,
          dataMode: scope.dataMode,
          captureCount: event.captures.length,
        },
      })
    return { eventId: event.id, status: 'expired' as const, captureRevisionId: captureId }
  }
  private async audit(
    context: RequestContext,
    tx: EvidenceRetentionWritePorts,
    input: Parameters<typeof recordAuditEvent>[1],
  ) {
    try {
      await recordAuditEvent(context, input, tx.audit)
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
  }
  async read(context: RequestContext, scope: EnterpriseScope, captureId: string) {
    const access = {
      actor: context.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read' as const,
    }
    await this.deps.currentAccess.requireReadAccess(access)
    const result = await this.deps.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(access)
      const evidenceContext = { scope: 'organization' as const, ...scope }
      const capture = await tx.evidence.getCapture(evidenceContext, captureId)
      if (!capture) throw new PlatformError('NOT_FOUND')
      const source = await tx.evidence.getSourceRevision(evidenceContext, capture.sourceRevisionId)
      if (!source) throw new PlatformError('INTEGRITY_VIOLATION')
      const kind: EnterpriseDataKind =
        source.sourceKind === 'organization_invoice'
          ? 'billing'
          : source.sourceKind === 'commercial_contract'
            ? 'commercial_contract'
            : ['telemetry', 'labor_record'].includes(source.sourceKind)
              ? 'measurement'
              : 'organization_reference'
      const references: EnterpriseDataReference[] = [
        { kind: 'organization', organizationId: scope.organizationId, dataKind: kind },
      ]
      await tx.currentAccess.requireReadAccess({ ...access, references })
      await tx.evidence.requireCurrentRights(
        evidenceContext,
        source.id,
        ['read'],
        this.deps.clock.now(),
      )
      const policy = await tx.retention.currentPolicy(scope, captureId)
      const expiry = policy ? await tx.retention.getExpiry(scope, policy.blobId) : null
      return {
        body: {
          captureRevisionId: captureId,
          policy,
          availability: expiry
            ? 'expired'
            : capture.capture.mode === 'stored'
              ? 'available'
              : 'link_only',
          expiryEventId: expiry?.id ?? null,
        },
        references,
        sourceRevisionId: source.id,
      }
    })
    await this.deps.currentAccess.requireReadAccess({ ...access, references: result.references })
    await this.deps.unitOfWork.readSnapshot((tx) =>
      tx.evidence.requireCurrentRights(
        { scope: 'organization', ...scope },
        result.sourceRevisionId,
        ['read'],
        this.deps.clock.now(),
      ),
    )
    return result.body
  }
}
