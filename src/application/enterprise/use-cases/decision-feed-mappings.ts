import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Clock } from '@/application/ports/clock'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import {
  assertEnterpriseScope,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import {
  assertDecisionFeedMapping,
  evaluateDecisionFeedMapping,
  type DecisionFeedMappingFields,
  type DecisionFeedMappingRevision,
} from '@/domain/enterprise/decision-feed-mapping'
import {
  assertDecisionFactIdentity,
  type DecisionFactIdentity,
} from '@/domain/enterprise/decision-fact-lineage'
import { decisionFactDataReferences } from '../decision-fact-access'
import { enterpriseRevisionHash } from '../revision-hash'
import type { EnterpriseReadPorts, EnterpriseUnitOfWork } from '../ports/enterprise-unit-of-work'
import type { DecisionFeedMappingCodec } from '../ports/decision-feed-mapping-repository'

export class DecisionFeedMappings {
  constructor(
    private readonly deps: {
      unitOfWork: EnterpriseUnitOfWork
      hasher: Hasher
      ids: IdGenerator
      clock: Clock
      codec: DecisionFeedMappingCodec
    },
  ) {}
  private async targets(
    tx: EnterpriseReadPorts,
    revision: DecisionFeedMappingRevision,
    active: boolean,
  ) {
    for (const segment of revision.segments)
      for (const recipient of segment.recipients) {
        const service = await tx.services.getRevision(revision, recipient.serviceRevisionId)
        if (!service || service.entityId !== recipient.serviceId)
          throw new PlatformError('NOT_FOUND')
        if (
          segment.period.timeZone !== service.effectivePeriod.timeZone ||
          Date.parse(segment.period.start) < Date.parse(service.effectivePeriod.start) ||
          Date.parse(segment.period.end) > Date.parse(service.effectivePeriod.end)
        )
          throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
        if (active) {
          const identity = await tx.services.getById(revision, recipient.serviceId)
          if (!identity || identity.archivedAt !== null || service.lifecycleState === 'retired')
            throw new PlatformError('VALIDATION_BLOCKED')
        }
      }
  }
  async save(
    context: RequestContext,
    input: {
      scope: EnterpriseScope
      sourceId: string
      serviceKey: string
      commandId: string
      expectedRevisionId: string | null
      expectedGeneration: number
      fields: DecisionFeedMappingFields
    },
  ) {
    const cloned = structuredClone(input),
      request = structuredClone(context)
    assertEnterpriseScope(cloned.scope)
    const fixed = {
      ...cloned,
      scope: {
        organizationId: cloned.scope.organizationId.toLowerCase(),
        dataMode: cloned.scope.dataMode,
      },
    }
    assertDecisionFactIdentity({ sourceRecordKey: fixed.serviceKey, sourceRevision: '1' })
    if (
      typeof fixed.sourceId !== 'string' ||
      !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(fixed.sourceId)
    )
      throw new PlatformError('MALFORMED_REQUEST')
    assertEnterpriseUuid(fixed.commandId)
    if (fixed.expectedRevisionId !== null) {
      assertEnterpriseUuid(fixed.expectedRevisionId)
      fixed.expectedRevisionId = fixed.expectedRevisionId.toLowerCase()
    }
    if (!Number.isSafeInteger(fixed.expectedGeneration) || fixed.expectedGeneration < 0)
      throw new PlatformError('MALFORMED_REQUEST')
    const fields = this.deps.codec.normalizeFields(fixed.fields)
    const requestHash = await this.deps.hasher.sha256Hex(
      canonicalJson({
        scope: fixed.scope,
        sourceId: fixed.sourceId,
        serviceKey: fixed.serviceKey,
        expectedRevisionId: fixed.expectedRevisionId,
        expectedGeneration: fixed.expectedGeneration,
        fields,
      }),
    )
    const result = await this.deps.unitOfWork.writeSnapshot(async (tx) => {
      const actor = await tx.currentAccess.requireWriteAccess({
        actor: request.actor,
        organizationId: fixed.scope.organizationId,
        action: 'resource.manage',
      })
      if (!tx.feedMappings) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      const existing = await tx.feedMappings.findCommand(fixed.scope, actor.userId, fixed.commandId)
      if (existing) {
        if (existing.requestHash !== requestHash) throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
        return { revision: existing.revision, replayed: true }
      }
      const previous = await tx.feedMappings.current(fixed.scope, fixed.sourceId, fixed.serviceKey)
      if (
        (previous?.id ?? null) !== fixed.expectedRevisionId ||
        (previous?.revisionNo ?? 0) !== fixed.expectedGeneration
      )
        throw new PlatformError('STALE_REVISION')
      if (previous?.syntheticDependency && !fields.syntheticDependency)
        throw new PlatformError('VALIDATION_FAILED')
      const instant = this.deps.clock.now()
      assertEnterpriseTimestamp(instant, 'createdAt')
      const unsigned: DecisionFeedMappingRevision = {
        ...fixed.scope,
        ...fields,
        id: this.deps.ids.next(),
        entityId: previous?.entityId ?? this.deps.ids.next(),
        revisionNo: (previous?.revisionNo ?? 0) + 1,
        parentRevisionId: previous?.id ?? null,
        schemaVersion: 1,
        payloadHash: '0'.repeat(64),
        createdAt: new Date(instant).toISOString(),
        createdBy: actor.userId,
        sourceId: fixed.sourceId,
        serviceKey: fixed.serviceKey,
      }
      const revision = {
        ...unsigned,
        payloadHash: await enterpriseRevisionHash(unsigned, this.deps.hasher),
      }
      assertDecisionFeedMapping(revision)
      await this.targets(tx, revision, true)
      await tx.feedMappings.append(revision, {
        commandId: fixed.commandId,
        requestHash,
        expectedRevisionId: fixed.expectedRevisionId,
        expectedGeneration: fixed.expectedGeneration,
      })
      await recordAuditEvent(
        { ...request, actor, now: new Date(revision.createdAt) },
        {
          organizationId: revision.organizationId,
          action: 'enterprise.feed_mapping_revised',
          targetId: revision.entityId,
          details: {
            dataMode: revision.dataMode,
            revisionId: revision.id,
            generation: revision.revisionNo,
          },
        },
        tx.audit,
      )
      return { revision, replayed: false }
    })
    await this.deps.unitOfWork.readSnapshot((tx) =>
      tx.currentAccess.requireReadAccess({
        actor: request.actor,
        organizationId: fixed.scope.organizationId,
        action: 'resource.manage',
      }),
    )
    return result
  }
  async resolve(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly sourceId: string
      readonly key: DecisionFactIdentity
    } & (
      | { readonly basis: 'current' }
      | { readonly basis: 'fixed'; readonly factHash: string; readonly mappingRevisionId: string }
    ),
  ) {
    const fixed = structuredClone(input),
      request = structuredClone(context)
    assertEnterpriseScope(fixed.scope)
    assertDecisionFactIdentity(fixed.key)
    const access = {
      actor: request.actor,
      organizationId: fixed.scope.organizationId,
      action: 'enterprise.read' as const,
    }
    const result = await this.deps.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(access)
      if (!tx.facts || !tx.feedMappings) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      const captured = await tx.facts.getFact(fixed.scope, fixed.sourceId, fixed.key)
      if (!captured) throw new PlatformError('NOT_FOUND')
      let fact = captured.fact,
        references = decisionFactDataReferences(fixed.scope, [fact.kind])
      await tx.currentAccess.requireReadAccess({ ...access, references })
      if (fixed.basis === 'current') {
        const lineage = await tx.facts.readLineage(fixed.scope, fixed.sourceId, fixed.key)
        if (!lineage) throw new PlatformError('NOT_FOUND')
        references = decisionFactDataReferences(
          fixed.scope,
          lineage.revisions.map((r) => r.kind),
        )
        await tx.currentAccess.requireReadAccess({ ...access, references })
        if (!lineage.current)
          return { basis: fixed.basis, sourceState: lineage.state, allocation: null, references }
        fact = lineage.current
      } else if (fixed.factHash !== fact.payloadHash) throw new PlatformError('FINGERPRINT_CHANGED')
      if (fact.operation === 'cancel')
        return {
          basis: fixed.basis,
          sourceState: 'cancelled' as const,
          allocation: null,
          references,
        }
      const mapping =
        fixed.basis === 'fixed'
          ? await tx.feedMappings.getRevision(fixed.scope, fixed.mappingRevisionId)
          : await tx.feedMappings.current(fixed.scope, fixed.sourceId, fact.serviceKey)
      if (fixed.basis === 'fixed' && !mapping) throw new PlatformError('NOT_FOUND')
      // 보관한 서비스의 과거 비용도 같은 고정 매핑으로 읽습니다. 활성 여부는 새 정책 저장 때 검사합니다.
      if (mapping) await this.targets(tx, mapping, false)
      return {
        basis: fixed.basis,
        sourceState: fixed.basis === 'fixed' ? ('fixed' as const) : ('current' as const),
        allocation: evaluateDecisionFeedMapping(fact, mapping),
        references,
      }
    })
    await this.deps.unitOfWork.readSnapshot((tx) =>
      tx.currentAccess.requireReadAccess({ ...access, references: result.references }),
    )
    return { basis: result.basis, sourceState: result.sourceState, allocation: result.allocation }
  }
}
