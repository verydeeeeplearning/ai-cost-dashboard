import { canonicalJson, compareText } from '@/application/mappers/canonical-json'
import type { Clock } from '@/application/ports/clock'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { authorize } from '@/domain/platform/access/authorize'
import type { Permission } from '@/domain/platform/access/permissions'
import {
  assertEnterpriseScope,
  assertEnterpriseTimestamp,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import { DECISION_FACT_KINDS, type DecisionFactKind } from '@/domain/enterprise/decision-fact'
import type { EnterpriseDataKind, EnterpriseDataReference } from '../access'
import type { DecisionFeedSource, DecisionFactBatch } from '../dtos/decision-fact-feed'
import {
  DecisionFeedUnavailableError,
  type DecisionFactCodec,
  type DecisionFactFeed,
  type DecisionFeedRetryDelay,
} from '../ports/decision-fact-feed'
import type {
  EnterpriseUnitOfWork,
  EnterpriseReadPorts,
  EnterpriseTransactionalPorts,
} from '../ports/enterprise-unit-of-work'

const permissions: Record<DecisionFactKind, Permission> = {
  usage: 'measurement.manage',
  billing: 'billing.manage',
  outcome: 'measurement.manage',
  labor: 'measurement.manage',
  resource: 'resource.manage',
  contract: 'commercial_contract.manage',
  budget: 'portfolio.write',
  execution: 'measurement.manage',
  revenue: 'value.write',
}
const dataKinds: Record<DecisionFactKind, EnterpriseDataKind> = {
  usage: 'measurement',
  billing: 'billing',
  outcome: 'measurement',
  labor: 'measurement',
  resource: 'billing',
  contract: 'commercial_contract',
  budget: 'billing',
  execution: 'measurement',
  revenue: 'value',
}
function sameScope(expected: EnterpriseScope, actual: EnterpriseScope) {
  if (
    !actual ||
    typeof actual.organizationId !== 'string' ||
    actual.organizationId.toLowerCase() !== expected.organizationId.toLowerCase() ||
    actual.dataMode !== expected.dataMode
  )
    throw new PlatformError('NOT_FOUND')
}

export class IngestDecisionFacts {
  constructor(
    private readonly deps: {
      readonly unitOfWork: EnterpriseUnitOfWork
      readonly feed: DecisionFactFeed
      readonly codec: DecisionFactCodec
      readonly clock: Clock
      readonly ids: IdGenerator
      readonly hasher: Hasher
      readonly delay: DecisionFeedRetryDelay
    },
  ) {}

  private async access(
    tx: EnterpriseReadPorts | EnterpriseTransactionalPorts,
    context: RequestContext,
    scope: EnterpriseScope,
    source: DecisionFeedSource,
    write: boolean,
  ) {
    const references: EnterpriseDataReference[] = [
      ...new Set(source.factKinds.map((kind) => dataKinds[kind])),
    ].map((dataKind) => ({ kind: 'organization', organizationId: scope.organizationId, dataKind }))
    const request = {
      actor: context.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.write' as const,
      references,
    }
    const actor = write
      ? await (tx as EnterpriseTransactionalPorts).currentAccess.requireWriteAccess(request)
      : await tx.currentAccess.requireReadAccess(request)
    for (const permission of new Set(source.factKinds.map((kind) => permissions[kind])))
      if (
        !authorize(actor, permission, {
          kind: 'organization',
          organizationId: scope.organizationId,
        }).allowed
      )
        throw new PlatformError('FORBIDDEN')
    if (!tx.facts) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    return actor
  }

  private async describe(context: RequestContext, scope: EnterpriseScope, sourceId: string) {
    assertEnterpriseScope(scope)
    await this.deps.unitOfWork.readSnapshot((tx) =>
      tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: scope.organizationId,
        action: 'enterprise.write',
      }),
    )
    if (this.deps.feed.adapterKind !== 'synthetic') throw new PlatformError('VALIDATION_BLOCKED')
    const descriptor = await this.deps.feed.describe(scope)
    const source = descriptor.source
    if (
      descriptor.connection.adapterKind !== 'synthetic' ||
      descriptor.connection.availability !== 'available'
    )
      throw new PlatformError('VALIDATION_BLOCKED')
    if (
      source.id !== sourceId ||
      source.connectionId !== descriptor.connection.id ||
      !source.factKinds.length ||
      source.factKinds.length > 9 ||
      source.factKinds.some((kind) => !DECISION_FACT_KINDS.includes(kind))
    )
      throw new PlatformError('NOT_FOUND')
    await this.deps.unitOfWork.readSnapshot((tx) => this.access(tx, context, scope, source, false))
    return source
  }

  async syncOnce(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly sourceId: string
      readonly through: string
      readonly limit: number
    },
  ) {
    const fixed = structuredClone(input),
      request = structuredClone(context)
    assertEnterpriseTimestamp(fixed.through, 'through')
    if (
      !Number.isInteger(fixed.limit) ||
      fixed.limit < 1 ||
      fixed.limit > 500 ||
      Date.parse(fixed.through) > Date.parse(this.deps.clock.now())
    )
      throw new PlatformError('MALFORMED_REQUEST')
    const source = await this.describe(request, fixed.scope, fixed.sourceId)
    const checkpoint = await this.deps.unitOfWork.readSnapshot(async (tx) => {
      await this.access(tx, request, fixed.scope, source, false)
      return tx.facts!.getCheckpoint(fixed.scope, fixed.sourceId)
    })
    let failure = 'FEED_PERMANENT_FAILURE',
      retryAfter: string | null = null
    for (let attempt = 0; attempt < 3; attempt++) {
      let batch: DecisionFactBatch
      try {
        batch = await this.deps.feed.readBatch({ ...fixed, cursor: checkpoint?.cursor ?? null })
      } catch (error) {
        if (!(error instanceof DecisionFeedUnavailableError)) {
          failure = 'FEED_PERMANENT_FAILURE'
          retryAfter = null
          break
        }
        failure = 'FEED_TEMPORARILY_UNAVAILABLE'
        const delay =
          Number.isFinite(error.retryAfterMs) && error.retryAfterMs >= 0
            ? Math.min(error.retryAfterMs, 86400000)
            : 60000
        retryAfter = new Date(
          Date.parse(this.deps.clock.now()) + Math.max(delay, 5000),
        ).toISOString()
        if (attempt === 2 || delay > 5000) break
        await this.deps.delay.wait(Math.max(delay, 100 * 2 ** attempt))
        await this.deps.unitOfWork.readSnapshot((tx) =>
          this.access(tx, request, fixed.scope, source, false),
        )
        continue
      }
      if (
        !batch ||
        !Array.isArray(batch.records) ||
        batch.records.some((fact) => !fact || typeof fact !== 'object')
      )
        throw new PlatformError('MALFORMED_REQUEST')
      if (
        batch.cursor !== (checkpoint?.cursor ?? null) ||
        batch.records.length > fixed.limit ||
        [batch.watermark, batch.dataThrough].some(
          (value) => value !== null && Date.parse(value) > Date.parse(fixed.through),
        ) ||
        batch.records.some((fact) => Date.parse(fact.observedAt) > Date.parse(fixed.through))
      )
        throw new PlatformError('VALIDATION_FAILED')
      return this.commit(request, fixed.scope, source, batch, null, null)
    }
    const batch: DecisionFactBatch = {
      format: 'ai-cost-dashboard/decision-fact-batch',
      version: 1,
      scope: fixed.scope,
      sourceId: fixed.sourceId,
      cursor: checkpoint?.cursor ?? null,
      nextCursor: checkpoint?.cursor ?? null,
      watermark: checkpoint?.watermark ?? null,
      dataThrough: checkpoint?.dataThrough ?? null,
      records: [],
      hasMore: false,
    }
    return this.commit(request, fixed.scope, source, batch, failure, retryAfter, fixed.through)
  }

  async ingestBatch(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly sourceId: string
      readonly batch: DecisionFactBatch
    },
  ) {
    const scope = { ...input.scope },
      request = structuredClone(context),
      sourceId = input.sourceId
    const batch = structuredClone(input.batch)
    const source = await this.describe(request, scope, sourceId)
    return this.commit(request, scope, source, batch, null, null)
  }

  private async commit(
    context: RequestContext,
    scope: EnterpriseScope,
    source: DecisionFeedSource,
    input: DecisionFactBatch,
    failure: string | null,
    retryAfter: string | null,
    failureThrough?: string,
  ) {
    if (!input || typeof input !== 'object') throw new PlatformError('MALFORMED_REQUEST')
    sameScope(scope, input.scope)
    if (
      input.format !== 'ai-cost-dashboard/decision-fact-batch' ||
      input.version !== 1 ||
      input.sourceId !== source.id ||
      !Array.isArray(input.records) ||
      input.records.length > 500 ||
      typeof input.hasMore !== 'boolean'
    )
      throw new PlatformError('MALFORMED_REQUEST')
    if (
      Object.keys(input).some(
        (key) =>
          ![
            'format',
            'version',
            'scope',
            'sourceId',
            'cursor',
            'nextCursor',
            'watermark',
            'dataThrough',
            'records',
            'hasMore',
          ].includes(key),
      ) ||
      Object.keys(input.scope).some((key) => !['organizationId', 'dataMode'].includes(key))
    )
      throw new PlatformError('MALFORMED_REQUEST')
    for (const cursor of [input.cursor, input.nextCursor])
      if (
        cursor !== null &&
        (typeof cursor !== 'string' ||
          cursor.length > 2048 ||
          cursor.length === 0 ||
          cursor.includes('\0') ||
          !cursor.isWellFormed())
      )
        throw new PlatformError('MALFORMED_REQUEST')
    const receivedAt = this.deps.clock.now()
    assertEnterpriseTimestamp(receivedAt, 'receivedAt')
    for (const date of [input.watermark, input.dataThrough])
      if (date !== null) {
        assertEnterpriseTimestamp(date, 'watermark')
        if (Date.parse(date) > Date.parse(receivedAt)) throw new PlatformError('VALIDATION_FAILED')
      }
    for (const record of input.records) {
      sameScope(scope, record)
      if (record.sourceId !== source.id || !source.factKinds.includes(record.kind))
        throw new PlatformError('NOT_FOUND')
      if (!record.syntheticDependency || record.sourceKind !== 'synthetic_fixture')
        throw new PlatformError('VALIDATION_BLOCKED')
      if (
        typeof record.sourceRecordKey !== 'string' ||
        typeof record.sourceRevision !== 'string' ||
        typeof record.payloadHash !== 'string'
      )
        throw new PlatformError('MALFORMED_REQUEST')
    }
    const batch = structuredClone({
      ...input,
      records: [...input.records].sort(
        (a, b) =>
          compareText(a.sourceRecordKey, b.sourceRecordKey) ||
          compareText(a.sourceRevision, b.sourceRevision) ||
          compareText(a.payloadHash, b.payloadHash),
      ),
    })
    const serialized = canonicalJson(batch)
    if (serialized.length > 2097152 || new TextEncoder().encode(serialized).byteLength > 2097152)
      throw new PlatformError('PAYLOAD_TOO_LARGE')
    let rejectionCode = failure
    let facts: { id: string; fact: ReturnType<DecisionFactCodec['parse']> }[] = []
    if (!failure) {
      try {
        facts = batch.records.map((value) => ({
          id: this.deps.ids.next(),
          fact: this.deps.codec.parse(value),
        }))
        if (batch.hasMore && (batch.records.length === 0 || batch.nextCursor === batch.cursor))
          throw new Error('INVALID_CURSOR')
        if (
          facts.some(
            ({ fact }) =>
              batch.watermark === null ||
              batch.dataThrough === null ||
              Date.parse(fact.observedAt) > Date.parse(batch.watermark) ||
              Date.parse(fact.eventTime) > Date.parse(batch.dataThrough),
          )
        )
          throw new Error('INVALID_WATERMARK')
      } catch {
        rejectionCode = 'INVALID_FACT_BATCH'
        facts = []
      }
    }
    const preparedBatch = rejectionCode ? batch : { ...batch, records: facts.map((v) => v.fact) }
    const canonicalPayload = failure
      ? canonicalJson({ batch, failure, through: failureThrough })
      : canonicalJson(preparedBatch)
    const batchHash = await this.deps.hasher.sha256Hex(canonicalPayload)
    const receiptId = this.deps.ids.next()
    const result = await this.deps.unitOfWork.writeSnapshot(async (tx) => {
      const actor = await this.access(tx, context, scope, source, true)
      const checkpoint = await tx.facts!.getCheckpoint(scope, source.id)
      const result = await tx.facts!.commitBatch({
        scope,
        sourceId: source.id,
        receiptId,
        batchHash,
        canonicalPayload,
        batch: preparedBatch,
        facts,
        expectedGeneration: checkpoint?.generation ?? 0,
        actorUserId: actor.userId,
        receivedAt,
        rejectionCode,
        retryAfter,
      })
      if (!result.replayed)
        await recordAuditEvent(
          { ...context, actor, now: new Date(receivedAt) },
          {
            organizationId: scope.organizationId,
            action: 'enterprise.fact_batch_recorded',
            targetId: result.receipt.id,
            details: {
              dataMode: scope.dataMode,
              acceptedCount: result.receipt.acceptedCount,
              duplicateCount: result.receipt.duplicateCount,
              rejectedCount: result.receipt.rejectedCount,
              statusCode:
                result.receipt.status === 'applied'
                  ? 'FACT_BATCH_APPLIED'
                  : result.receipt.rejectionCode!,
            },
          },
          tx.audit,
        )
      return result
    })
    await this.deps.unitOfWork.readSnapshot((tx) => this.access(tx, context, scope, source, false))
    return result
  }
}
