import { compareText } from '@/application/mappers/canonical-json'
import type { Clock } from '@/application/ports/clock'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  assertEnterpriseScope,
  assertEnterpriseTimestamp,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import { DECISION_FACT_KINDS } from '@/domain/enterprise/decision-fact'
import {
  decisionFactDataReferences,
  requireDecisionFactCollectionPermissions,
} from '../decision-fact-access'
import type { DecisionFeedSource } from '../dtos/decision-fact-feed'
import type { DecisionFeedStatus, DecisionFeedStatusView } from '../dtos/decision-feed-status'
import type {
  DecisionFactCodec,
  DecisionFactFeed,
  DecisionFeedRetryDelay,
} from '../ports/decision-fact-feed'
import type { EnterpriseReadPorts, EnterpriseUnitOfWork } from '../ports/enterprise-unit-of-work'
import { IngestDecisionFacts } from './ingest-decision-facts'

export interface DecisionFeedSyncRegistration {
  readonly source: DecisionFeedSource
  readonly feed: DecisionFactFeed
  readonly policy: {
    readonly version: string
    readonly intervalMs: number
    readonly maxDataLagMs: number
    readonly batchSize: number
  }
}

const boundedInteger = (value: number, min: number, max: number) =>
  Number.isSafeInteger(value) && value >= min && value <= max

/** 기존 수집·영수증·checkpoint를 재사용합니다. 조회에서는 어댑터를 호출하지 않습니다. */
export class SyncDecisionFactFeeds {
  private readonly registrations: readonly DecisionFeedSyncRegistration[]
  private readonly scope: EnterpriseScope
  constructor(
    private readonly deps: {
      readonly scope: EnterpriseScope
      readonly unitOfWork: EnterpriseUnitOfWork
      readonly registrations: readonly DecisionFeedSyncRegistration[]
      readonly clock: Clock
      readonly codec: DecisionFactCodec
      readonly ids: IdGenerator
      readonly hasher: Hasher
      readonly delay: DecisionFeedRetryDelay
    },
  ) {
    assertEnterpriseScope(deps.scope)
    this.scope = { ...deps.scope, organizationId: deps.scope.organizationId.toLowerCase() }
    if (!boundedInteger(deps.registrations.length, 1, 16))
      throw new PlatformError('MALFORMED_REQUEST')
    const ids = new Set<string>()
    for (const { source, feed, policy } of deps.registrations) {
      if (feed.adapterKind !== 'synthetic') throw new PlatformError('VALIDATION_BLOCKED')
      if (
        !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(source.id) ||
        ids.has(source.id) ||
        !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(source.connectionId) ||
        !source.factKinds.length ||
        new Set(source.factKinds).size !== source.factKinds.length ||
        source.factKinds.some((kind) => !DECISION_FACT_KINDS.includes(kind)) ||
        !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$/.test(policy.version) ||
        !boundedInteger(policy.intervalMs, 1000, 31 * 86400000) ||
        !boundedInteger(policy.maxDataLagMs, 0, 366 * 86400000) ||
        !boundedInteger(policy.batchSize, 1, 500)
      )
        throw new PlatformError('MALFORMED_REQUEST')
      ids.add(source.id)
    }
    this.registrations = deps.registrations
      .map(({ source, feed, policy }) => ({
        source: structuredClone(source),
        feed,
        policy: { ...policy },
      }))
      .toSorted((a, b) => compareText(a.source.id, b.source.id))
  }

  private now() {
    const value = this.deps.clock.now()
    assertEnterpriseTimestamp(value, 'clock')
    return new Date(value).toISOString()
  }

  private async access(
    tx: EnterpriseReadPorts,
    context: RequestContext,
    scope: EnterpriseScope,
    collect: boolean,
  ) {
    const kinds = [...new Set(this.registrations.flatMap(({ source }) => source.factKinds))]
    const actor = await tx.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: scope.organizationId,
      action: collect ? 'enterprise.write' : 'enterprise.read',
      references: decisionFactDataReferences(scope, kinds),
    })
    if (
      scope.organizationId !== this.scope.organizationId ||
      scope.dataMode !== this.scope.dataMode
    )
      throw new PlatformError('NOT_FOUND')
    if (collect) requireDecisionFactCollectionPermissions(actor, scope, kinds)
    if (!tx.facts) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
  }

  async read(context: RequestContext, input: EnterpriseScope): Promise<DecisionFeedStatusView> {
    assertEnterpriseScope(input)
    const scope = { ...input, organizationId: input.organizationId.toLowerCase() },
      request = structuredClone(context)
    const generatedAt = this.now(),
      now = Date.parse(generatedAt)
    const sources = await this.deps.unitOfWork.readSnapshot(async (tx) => {
      await this.access(tx, request, scope, false)
      const states: DecisionFeedStatus[] = []
      for (const { source, policy } of this.registrations) {
        const checkpoint = await tx.facts!.getCheckpoint(scope, source.id)
        const latest = (await tx.facts!.listReceipts(scope, source.id, 1))[0] ?? null
        const lastSuccess = checkpoint?.lastBatchId
          ? await tx.facts!.getReceipt(scope, source.id, checkpoint.lastBatchId)
          : null
        const activity = await tx.facts!.listKindActivity(scope, source.id)
        if (activity.some((item) => !source.factKinds.includes(item.kind)))
          throw new PlatformError('INTEGRITY_VIOLATION')
        const coverage: DecisionFeedStatus['coverage'] = source.factKinds
          .toSorted(compareText)
          .map((kind) => {
            const item = activity.find((value) => value.kind === kind)
            return {
              kind,
              latestEventAt: item?.latestEventAt ?? null,
              latestObservedAt: item?.latestObservedAt ?? null,
              recordCount: item?.recordCount ?? '0',
              freshness: item
                ? now - Date.parse(item.latestEventAt) > policy.maxDataLagMs
                  ? 'stale'
                  : 'current'
                : 'unknown',
            }
          })
        if (
          (checkpoint?.lastBatchId && (!lastSuccess || lastSuccess.status !== 'applied')) ||
          (latest && Date.parse(latest.receivedAt) > now)
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        const rejected = latest?.status === 'rejected'
        const temporary =
          rejected &&
          latest.rejectionCode === 'FEED_TEMPORARILY_UNAVAILABLE' &&
          latest.retryAfter !== null
        const collection: DecisionFeedStatus['collection'] = rejected
          ? temporary
            ? Date.parse(latest.retryAfter!) > now
              ? 'retry_wait'
              : 'retry_due'
            : 'blocked'
          : lastSuccess
            ? lastSuccess.hasMore
              ? 'backlog'
              : 'caught_up'
            : 'not_started'
        const dataThrough = checkpoint?.dataThrough ?? null
        const nextAttemptAt =
          collection === 'blocked'
            ? null
            : temporary
              ? latest.retryAfter
              : collection === 'backlog' || !latest
                ? generatedAt
                : new Date(Date.parse(latest.receivedAt) + policy.intervalMs).toISOString()
        states.push({
          sourceId: source.id,
          connectionId: source.connectionId,
          policyVersion: policy.version,
          syntheticDependency: true,
          generatedAt,
          collection,
          availability:
            dataThrough === null
              ? 'empty'
              : rejected ||
                  lastSuccess?.hasMore ||
                  coverage.some((item) => item.freshness === 'unknown')
                ? 'partial'
                : 'ready',
          freshness: coverage.some((item) => item.freshness === 'stale')
            ? 'stale'
            : coverage.some((item) => item.freshness === 'unknown')
              ? 'unknown'
              : 'current',
          dataThrough,
          watermark: checkpoint?.watermark ?? null,
          lastCheckedAt: latest?.receivedAt ?? null,
          lastSuccessfulCheckAt: lastSuccess?.receivedAt ?? null,
          checkedThrough: lastSuccess && !lastSuccess.hasMore ? lastSuccess.requestedThrough : null,
          latestReceiptId: latest?.id ?? null,
          checkpointGeneration: checkpoint?.generation ?? 0,
          acceptedTotal: checkpoint?.acceptedTotal ?? '0',
          duplicateTotal: checkpoint?.duplicateTotal ?? '0',
          rejectedTotal: checkpoint?.rejectedTotal ?? '0',
          nextAttemptAt,
          retryAfter: rejected ? latest.retryAfter : null,
          lastErrorCode: rejected ? latest.rejectionCode : null,
          coverage,
        })
      }
      return states
    })
    await this.deps.unitOfWork.readSnapshot((tx) => this.access(tx, request, scope, false))
    return { scope, generatedAt, customerConnectionsEnabled: false, sources }
  }

  async sync(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly maxBatches: number
      readonly retryFailedSourceIds?: readonly string[]
    },
  ) {
    const fixed = structuredClone(input),
      request = structuredClone(context)
    assertEnterpriseScope(fixed.scope)
    const scope = { ...fixed.scope, organizationId: fixed.scope.organizationId.toLowerCase() }
    const retry = new Set(fixed.retryFailedSourceIds ?? [])
    if (
      !boundedInteger(fixed.maxBatches, this.registrations.length, 32) ||
      retry.size !== (fixed.retryFailedSourceIds?.length ?? 0) ||
      [...retry].some((id) => !this.registrations.some(({ source }) => source.id === id))
    )
      throw new PlatformError('MALFORMED_REQUEST')
    await this.deps.unitOfWork.readSnapshot((tx) => this.access(tx, request, scope, true))
    const through = this.now()
    const initial = await this.read(request, scope)
    const pending = new Set(
      initial.sources
        .filter(
          (state) =>
            (state.collection === 'blocked' && retry.has(state.sourceId)) ||
            (state.nextAttemptAt !== null &&
              Date.parse(state.nextAttemptAt) <= Date.parse(through)),
        )
        .map((state) => state.sourceId),
    )
    let batchesAttempted = 0
    while (pending.size && batchesAttempted < fixed.maxBatches) {
      for (const registration of this.registrations) {
        if (!pending.has(registration.source.id) || batchesAttempted >= fixed.maxBatches) continue
        const result = await new IngestDecisionFacts({
          ...this.deps,
          feed: registration.feed,
        }).syncOnce(request, {
          scope,
          sourceId: registration.source.id,
          through,
          limit: registration.policy.batchSize,
        })
        batchesAttempted++
        if (result.receipt.status === 'rejected' || !result.receipt.hasMore)
          pending.delete(registration.source.id)
      }
    }
    await this.deps.unitOfWork.readSnapshot((tx) => this.access(tx, request, scope, true))
    return { ...(await this.read(request, scope)), batchesAttempted }
  }
}
