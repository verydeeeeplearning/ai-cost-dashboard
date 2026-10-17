import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import {
  assertDecisionValueAttribution,
  type DecisionValueEffectOrigin,
} from '@/domain/enterprise/decision-value-attribution'
import type {
  CreateDecisionValueAttribution,
  StoredDecisionValueAttribution,
  DecisionValueAttributionView,
} from '../dtos/decision-value-attribution'
import type {
  DecisionValueAttributionReadPorts,
  DecisionValueAttributionWritePorts,
  DecisionValueAttributionUnitOfWork,
} from '../ports/decision-value-attributions'

export async function decisionValueEffectKey(
  scope: EnterpriseScope,
  origin: DecisionValueEffectOrigin,
  hasher: Hasher,
) {
  assertEnterpriseScope(scope)
  assertEnterpriseUuid(origin.sourceEntityId, 'sourceEntityId')
  if (!origin.economicEventId.trim() || origin.economicEventId.length > 200)
    throw new PlatformError('VALIDATION_FAILED')
  return `effect:${await hasher.sha256Hex(canonicalJson({ organizationId: scope.organizationId.toLowerCase(), dataMode: scope.dataMode, sourceEntityId: origin.sourceEntityId.toLowerCase(), economicEventId: origin.economicEventId }))}`
}
export class ManageDecisionValueAttribution {
  constructor(
    private readonly deps: {
      unitOfWork: DecisionValueAttributionUnitOfWork
      hasher: Hasher
      ids: IdGenerator
      writerEnabled: boolean
      requestNow?: () => Date
    },
  ) {}
  private validate(input: CreateDecisionValueAttribution) {
    assertEnterpriseScope(input)
    for (const id of [input.caseId, input.comparisonId, input.valueClaimRevisionId])
      assertEnterpriseUuid(id)
    if (
      !/^[a-f0-9]{64}$/.test(input.comparisonPayloadHash) ||
      !/^[a-f0-9]{64}$/.test(input.valueClaimPayloadHash) ||
      !input.logicalCommandId.trim() ||
      input.logicalCommandId.length > 200 ||
      !['representative', 'excluded'].includes(input.resolution)
    )
      throw new PlatformError('MALFORMED_REQUEST')
  }
  private async digest(value: StoredDecisionValueAttribution) {
    const unsigned: Record<string, unknown> = { ...value }
    delete unsigned.payloadHash
    return this.deps.hasher.sha256Hex(canonicalJson(unsigned))
  }
  private async checked(
    c: RequestContext,
    scope: EnterpriseScope,
    document: StoredDecisionValueAttribution,
    tx: DecisionValueAttributionReadPorts,
    purpose: 'read' | 'process' | 'internal_report',
  ) {
    if (
      document.organizationId !== scope.organizationId ||
      document.dataMode !== scope.dataMode ||
      (await this.digest(document)) !== document.payloadHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    await tx.currentAccess.requireReadAccess({
      actor: c.actor,
      organizationId: scope.organizationId,
      action: purpose === 'process' ? 'value.review' : 'value.read',
    })
    await tx.sources.requireCurrentSources(c, document, purpose)
    const now = this.deps.requestNow?.() ?? new Date()
    if (now.getTime() !== c.now.getTime())
      await tx.sources.requireCurrentSources({ ...c, now }, document, purpose)
  }
  async create(
    c: RequestContext,
    input: CreateDecisionValueAttribution,
    transaction?: DecisionValueAttributionWritePorts,
  ) {
    this.validate(input)
    if (!this.deps.writerEnabled || input.dataMode !== 'demo')
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const work = async (tx: DecisionValueAttributionWritePorts) => {
      const actor = await tx.currentAccess.requireWriteAccess({
        actor: c.actor,
        organizationId: input.organizationId,
        action: 'value.review',
      })
      const commandHash = await this.deps.hasher.sha256Hex(canonicalJson(input)),
        existing = await tx.attributions.findCommand(
          input,
          input.caseId,
          actor.userId,
          input.logicalCommandId,
        )
      if (existing) {
        if (existing.commandHash !== commandHash) throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
        await this.checked(c, input, existing, tx, 'process')
        return existing
      }
      const sources = await tx.sources.hydrate(c, input, 'process'),
        { comparison, claim, effectOrigin } = sources
      if (
        comparison.id !== input.comparisonId ||
        comparison.caseId !== input.caseId ||
        comparison.payloadHash !== input.comparisonPayloadHash ||
        claim.id !== input.valueClaimRevisionId ||
        claim.payloadHash !== input.valueClaimPayloadHash ||
        comparison.organizationId !== input.organizationId ||
        comparison.dataMode !== input.dataMode ||
        claim.effectKey !== (await decisionValueEffectKey(input, effectOrigin, this.deps.hasher))
      )
        throw new PlatformError('FINGERPRINT_CHANGED')
      await tx.currentAccess.requireWriteAccess({
        actor: c.actor,
        organizationId: input.organizationId,
        action: 'value.review',
        references: sources.dataReferences,
      })
      const unsigned: StoredDecisionValueAttribution = {
        ...comparison.result.basis,
        id: this.deps.ids.next(),
        schemaVersion: 1,
        policyVersion: 'decision-value-attribution/1',
        caseId: comparison.caseId,
        caseRevisionId: comparison.caseRevisionId,
        decisionRecordId: comparison.decisionRecordId,
        comparisonId: comparison.id,
        comparisonPayloadHash: comparison.payloadHash,
        valueClaimRevisionId: claim.id,
        valueClaimPayloadHash: claim.payloadHash,
        valueEntityId: claim.entityId,
        effectKey: claim.effectKey,
        effectOrigin,
        resolution: input.resolution,
        createdAt: c.now.toISOString(),
        createdBy: actor.userId,
        payloadHash: '0'.repeat(64),
        syntheticDependency:
          comparison.syntheticDependency || claim.syntheticDependency || input.dataMode === 'demo',
        logicalCommandId: input.logicalCommandId,
        commandHash,
      }
      assertDecisionValueAttribution(unsigned, claim, comparison.result.basis)
      if (
        input.resolution === 'representative' &&
        !(await tx.attributions.reserveRepresentative(input, {
          effectKey: claim.effectKey,
          caseId: comparison.caseId,
          valueEntityId: claim.entityId,
        }))
      )
        throw new PlatformError('VALIDATION_REQUIRED', 'DUPLICATE_VALUE_ATTRIBUTION')
      const document = { ...unsigned, payloadHash: await this.digest(unsigned) }
      await tx.attributions.insert(document)
      await tx.audit.recordAttribution({ ...c, actor }, document)
      return document
    }
    return transaction ? work(transaction) : this.deps.unitOfWork.writeSnapshot(work)
  }
  async authorizeReplay(
    c: RequestContext,
    input: CreateDecisionValueAttribution,
    tx: DecisionValueAttributionWritePorts,
  ) {
    this.validate(input)
    const actor = await tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: input.organizationId,
      action: 'value.review',
    })
    const document = await tx.attributions.findCommand(
      input,
      input.caseId,
      actor.userId,
      input.logicalCommandId,
    )
    if (
      !document ||
      document.commandHash !== (await this.deps.hasher.sha256Hex(canonicalJson(input)))
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    await this.checked({ ...c, actor }, input, document, tx, 'process')
  }
  async listInSnapshot(
    c: RequestContext,
    scope: EnterpriseScope,
    input: { caseId: string; comparisonId: string },
    tx: DecisionValueAttributionReadPorts,
    purpose: 'read' | 'process' | 'internal_report' = 'read',
  ): Promise<{ items: readonly DecisionValueAttributionView[] }> {
    await tx.currentAccess.requireReadAccess({
      actor: c.actor,
      organizationId: scope.organizationId,
      action: 'value.read',
    })
    if (!tx.attributions.list) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    const documents = await tx.attributions.list(scope, { ...input, limit: 100 })
    if (documents.length >= 100)
      throw new PlatformError('VALIDATION_REQUIRED', 'VALUE_ATTRIBUTION_LIST_LIMIT')
    const items: DecisionValueAttributionView[] = []
    for (const document of documents) {
      if (document.caseId !== input.caseId || document.comparisonId !== input.comparisonId)
        throw new PlatformError('INTEGRITY_VIOLATION')
      await this.checked(c, scope, document, tx, purpose)
      const sources = await tx.sources.hydrate(
        c,
        {
          ...scope,
          caseId: document.caseId,
          comparisonId: document.comparisonId,
          comparisonPayloadHash: document.comparisonPayloadHash,
          valueClaimRevisionId: document.valueClaimRevisionId,
          valueClaimPayloadHash: document.valueClaimPayloadHash,
          resolution: document.resolution,
          logicalCommandId: document.logicalCommandId,
        },
        purpose,
      )
      assertDecisionValueAttribution(document, sources.claim, sources.comparison.result.basis)
      const current = sources.currentClaim ?? null
      const isPinned =
        current?.id === sources.claim.id && current.payloadHash === sources.claim.payloadHash
      const restrictions = [
        ...(sources.currentRestrictions ?? []),
        ...(!current
          ? ['VALUE_CURRENT_REVIEW_UNAVAILABLE']
          : !isPinned
            ? ['VALUE_CLAIM_NOT_CURRENT']
            : []),
        ...(current?.state === 'rejected' ? ['VALUE_CLAIM_REJECTED'] : []),
      ]
      items.push({
        document,
        claim: sources.claim,
        currentClaim: current
          ? {
              revisionId: current.id,
              payloadHash: current.payloadHash,
              state: current.state,
              duplicateResolution: current.duplicateResolution,
              isPinnedRevision: isPinned,
            }
          : null,
        currentRestrictions: [...new Set(restrictions)],
      })
    }
    return { items }
  }
  async readInSnapshot(
    c: RequestContext,
    scope: EnterpriseScope,
    input: { attributionId: string; caseId?: string },
    tx: DecisionValueAttributionReadPorts,
  ) {
    const document = await tx.attributions.getById(scope, input.attributionId)
    if (!document || (input.caseId && document.caseId !== input.caseId))
      throw new PlatformError('NOT_FOUND')
    await this.checked(c, scope, document, tx, 'read')
    return document
  }
  async read(
    c: RequestContext,
    input: { scope: EnterpriseScope; attributionId: string; caseId: string },
  ) {
    const first = await this.deps.unitOfWork.readSnapshot((tx) =>
        this.readInSnapshot(c, input.scope, input, tx),
      ),
      second = await this.deps.unitOfWork.readSnapshot((tx) =>
        this.readInSnapshot(
          { ...c, now: this.deps.requestNow?.() ?? new Date() },
          input.scope,
          input,
          tx,
        ),
      )
    if (canonicalJson(first) !== canonicalJson(second)) throw new PlatformError('STALE_REVISION')
    return second
  }
}
