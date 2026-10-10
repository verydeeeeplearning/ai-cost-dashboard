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
import { DECISION_FACT_KINDS } from '@/domain/enterprise/decision-fact'
import type { DecisionFeedSyncRun } from '@/domain/enterprise/decision-feed-sync-run'
import {
  decisionFactDataReferences,
  requireDecisionFactCollectionPermissions,
} from '../decision-fact-access'
import type { DecisionFeedSyncRunner } from '../ports/decision-feed-sync-runs'
import type {
  EnterpriseReadPorts,
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '../ports/enterprise-unit-of-work'

const requestCopy = (context: RequestContext): RequestContext => ({
  actor: structuredClone(context.actor),
  requestId: context.requestId,
  now: new Date(context.now),
})

export interface DecisionFeedTickResult {
  readonly status: 'processed' | 'waiting' | 'blocked' | 'exhausted' | 'outside_window'
  readonly nextAttemptAt: string | null
  readonly run: DecisionFeedSyncRun | null
}

export class DecisionFeedSyncRuns {
  constructor(
    private readonly deps: {
      readonly unitOfWork: EnterpriseUnitOfWork
      readonly runner: DecisionFeedSyncRunner
      readonly clock: Clock
      readonly ids: IdGenerator
      readonly hasher: Hasher
    },
  ) {}
  private scope(input: EnterpriseScope) {
    assertEnterpriseScope(input)
    if (input.dataMode !== 'demo') throw new PlatformError('VALIDATION_BLOCKED')
    return { ...input, organizationId: input.organizationId.toLowerCase() }
  }
  private now() {
    const value = this.deps.clock.now()
    assertEnterpriseTimestamp(value, 'time')
    return new Date(value).toISOString()
  }
  private async access(
    tx: EnterpriseReadPorts | EnterpriseTransactionalPorts,
    context: RequestContext,
    scope: EnterpriseScope,
    write = false,
  ) {
    const input = {
      actor: context.actor,
      organizationId: scope.organizationId,
      action: write ? ('enterprise.write' as const) : ('enterprise.read' as const),
      references: decisionFactDataReferences(scope, DECISION_FACT_KINDS),
    }
    const actor = write
      ? await (tx as EnterpriseTransactionalPorts).currentAccess.requireWriteAccess(input)
      : await tx.currentAccess.requireReadAccess(input)
    if (write) requireDecisionFactCollectionPermissions(actor, scope, DECISION_FACT_KINDS)
    if (!tx.feedSyncRuns) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    return actor
  }
  async create(
    context: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly commandId: string
      readonly through: string
      readonly retryFailed: boolean
      readonly expectedPreviousRunId?: string | null
    },
  ) {
    const request = requestCopy(context),
      fixed = structuredClone(input),
      scope = this.scope(input.scope)
    assertEnterpriseUuid(fixed.commandId)
    assertEnterpriseTimestamp(fixed.through, 'through')
    const through = new Date(fixed.through).toISOString(),
      config = this.deps.runner.configuration
    if (
      through < config.minimumThrough ||
      through > config.maximumThrough ||
      typeof fixed.retryFailed !== 'boolean'
    )
      throw new PlatformError('VALIDATION_FAILED')
    const requestHash = await this.deps.hasher.sha256Hex(
      canonicalJson({ scope, through, retryFailed: fixed.retryFailed }),
    )
    const created = await this.deps.unitOfWork.writeSnapshot(async (tx) => {
      const actor = await this.access(tx, request, scope, true)
      const prior = await tx.feedSyncRuns!.findCommand(
        scope,
        actor.userId,
        fixed.commandId.toLowerCase(),
      )
      if (prior) {
        if (prior.requestHash !== requestHash) throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
        return { run: prior, replayed: true }
      }
      const previous = await tx.feedSyncRuns!.latest(scope)
      if (
        fixed.expectedPreviousRunId !== undefined &&
        (previous?.id ?? null) !== fixed.expectedPreviousRunId
      )
        throw new PlatformError('REVISION_CONFLICT')
      if (
        previous &&
        (previous.state === 'queued' || previous.state === 'running' || previous.through > through)
      )
        throw new PlatformError('REVISION_CONFLICT')
      const now = this.now()
      const run: DecisionFeedSyncRun = {
        ...scope,
        id: this.deps.ids.next(),
        commandId: fixed.commandId.toLowerCase(),
        requestedBy: actor.userId,
        requestHash,
        through,
        retryFailed: fixed.retryFailed,
        generatorVersion: config.generatorVersion,
        policyVersion: config.policyVersion,
        createdAt: now,
        updatedAt: now,
        state: 'queued',
        attempt: 0,
        leaseGeneration: 0,
        leaseOwner: null,
        leaseUntil: null,
        finishedAt: null,
        outcome: null,
        receiptIds: [],
        errorCode: null,
      }
      await tx.feedSyncRuns!.insert(run)
      await recordAuditEvent(
        { ...request, actor, now: new Date(now) },
        {
          organizationId: scope.organizationId,
          action: 'enterprise.feed_sync_requested',
          targetId: run.id,
          details: { dataMode: scope.dataMode, generation: 0, statusCode: 'QUEUED' },
        },
        tx.audit,
      )
      return { run, replayed: false }
    })
    // 저장된 명령을 재전송하더라도 현재 수집 권한을 확인합니다.
    await this.deps.unitOfWork.writeSnapshot((tx) => this.access(tx, request, scope, true))
    return created
  }
  async read(context: RequestContext, input: EnterpriseScope, id: string) {
    const scope = this.scope(input),
      request = requestCopy(context)
    assertEnterpriseUuid(id)
    const result = await this.deps.unitOfWork.readSnapshot(async (tx) => {
      await this.access(tx, request, scope)
      const run = await tx.feedSyncRuns!.get(scope, id)
      if (!run) throw new PlatformError('NOT_FOUND')
      return run
    })
    await this.deps.unitOfWork.readSnapshot((tx) => this.access(tx, request, scope))
    return result
  }
  async tick(context: RequestContext, input: EnterpriseScope): Promise<DecisionFeedTickResult> {
    const scope = this.scope(input),
      request = requestCopy(context),
      config = this.deps.runner.configuration,
      now = this.now()
    const latest = await this.deps.unitOfWork.writeSnapshot(async (tx) => {
      await this.access(tx, request, scope, true)
      return tx.feedSyncRuns!.latest(scope)
    })
    const respond = async (result: DecisionFeedTickResult) => {
      await this.deps.unitOfWork.writeSnapshot((tx) => this.access(tx, request, scope, true))
      return result
    }
    const retryAt = (run: DecisionFeedSyncRun) =>
      new Date(Date.parse(run.updatedAt) + config.intervalMs).toISOString()
    const execute = async (run: DecisionFeedSyncRun) => {
      const current = await this.execute(request, scope, run.id, true)
      if (current.state === 'running' || current.state === 'queued')
        return respond({ status: 'waiting', nextAttemptAt: current.leaseUntil, run: current })
      if (current.state === 'failed')
        return respond({
          status: current.attempt >= 3 ? 'exhausted' : 'waiting',
          nextAttemptAt: current.attempt >= 3 ? null : retryAt(current),
          run: current,
        })
      return respond({ status: 'processed', nextAttemptAt: retryAt(current), run: current })
    }
    if (latest?.state === 'queued' || latest?.state === 'running') return execute(latest)
    if (latest?.state === 'failed') {
      if (latest.attempt >= 3)
        return respond({ status: 'exhausted', nextAttemptAt: null, run: latest })
      if (retryAt(latest) > now)
        return respond({ status: 'waiting', nextAttemptAt: retryAt(latest), run: latest })
      return execute(latest)
    }
    if (now < config.minimumThrough)
      return respond({
        status: 'outside_window',
        nextAttemptAt: config.minimumThrough,
        run: latest,
      })
    // 수동 시연이 먼저 전진한 시점을 되돌리거나 합성 생성기의 유효 구간을 늘리지 않습니다.
    const through = [
      now > config.maximumThrough ? config.maximumThrough : now,
      ...(latest ? [latest.through] : []),
    ]
      .sort()
      .at(-1)!
    const status = await this.deps.runner.read(request, scope, through)
    const due = status.sources.some(
      (source) => source.nextAttemptAt !== null && source.nextAttemptAt <= through,
    )
    if (!due) {
      const nextAttemptAt =
        status.sources
          .flatMap((source) => (source.nextAttemptAt ? [source.nextAttemptAt] : []))
          .sort()[0] ?? null
      return respond({
        status:
          nextAttemptAt === null
            ? 'blocked'
            : through >= config.maximumThrough
              ? 'outside_window'
              : 'waiting',
        nextAttemptAt: through >= config.maximumThrough ? null : nextAttemptAt,
        run: latest,
      })
    }
    const created = await this.create(request, {
      scope,
      commandId: this.deps.ids.next(),
      through,
      retryFailed: false,
      expectedPreviousRunId: latest?.id ?? null,
    })
    return execute(created.run)
  }
  async feeds(context: RequestContext, input: EnterpriseScope) {
    const scope = this.scope(input),
      request = requestCopy(context)
    const readLatest = () =>
      this.deps.unitOfWork.readSnapshot(async (tx) => {
        await this.access(tx, request, scope)
        return tx.feedSyncRuns!.latest(scope)
      })
    let latest = await readLatest()
    const clock = this.now(),
      config = this.deps.runner.configuration
    for (let attempt = 0; attempt < 2; attempt++) {
      const through = [clock, config.minimumThrough, ...(latest ? [latest.through] : [])]
        .sort()
        .at(-1)!
      try {
        const status = await this.deps.runner.read(request, scope, through)
        return {
          ...status,
          latestRun: latest
            ? {
                id: latest.id,
                state: latest.state,
                outcome: latest.outcome,
                attempt: latest.attempt,
                leaseUntil: latest.leaseUntil,
                through: latest.through,
              }
            : null,
        }
      } catch (error) {
        if (!(error instanceof PlatformError) || error.code !== 'INTEGRITY_VIOLATION') throw error
        const current = await readLatest()
        if (!current || current.through <= through) throw error
        // 다른 요청이 합성 시점을 전진시킨 경우만 새 경계로 재조회합니다.
        latest = current
      }
    }
    throw new PlatformError('REVISION_CONFLICT')
  }
  async execute(context: RequestContext, input: EnterpriseScope, id: string, retryFailed = false) {
    const scope = this.scope(input),
      request = requestCopy(context)
    assertEnterpriseUuid(id)
    const claim = await this.deps.unitOfWork.writeSnapshot(async (tx) => {
      const actor = await this.access(tx, request, scope, true)
      const current = await tx.feedSyncRuns!.get(scope, id)
      if (!current) throw new PlatformError('NOT_FOUND')
      const now = this.now()
      if (current.state === 'running' && current.attempt === 3 && current.leaseUntil! <= now) {
        const expired = await tx.feedSyncRuns!.finish(scope, id, {
          owner: current.leaseOwner!,
          leaseGeneration: current.leaseGeneration,
          now,
          failed: true,
          outcome: null,
          receiptIds: [],
        })
        if (!expired) throw new PlatformError('REVISION_CONFLICT')
        await recordAuditEvent(
          { ...request, actor, now: new Date(now) },
          {
            organizationId: scope.organizationId,
            action: 'enterprise.feed_sync_transitioned',
            targetId: id,
            details: {
              dataMode: scope.dataMode,
              generation: expired.leaseGeneration,
              statusCode: 'ATTEMPTS_EXHAUSTED',
            },
          },
          tx.audit,
        )
        return { current: expired, claimed: false }
      }
      if (
        current.state === 'completed' ||
        (current.state === 'failed' && !retryFailed) ||
        current.attempt >= 3
      )
        return { current, claimed: false }
      if ((await tx.feedSyncRuns!.latest(scope))?.id !== id)
        throw new PlatformError('REVISION_CONFLICT')
      const owner = this.deps.ids.next()
      const claimed = await tx.feedSyncRuns!.claim(
        scope,
        id,
        owner,
        now,
        new Date(Date.parse(now) + 120000).toISOString(),
      )
      if (!claimed) return { current, claimed: false }
      await recordAuditEvent(
        { ...request, actor, now: new Date(now) },
        {
          organizationId: scope.organizationId,
          action: 'enterprise.feed_sync_transitioned',
          targetId: id,
          details: {
            dataMode: scope.dataMode,
            generation: claimed.leaseGeneration,
            statusCode: 'RUNNING',
          },
        },
        tx.audit,
      )
      return { current: claimed, claimed: true }
    })
    if (!claim.claimed) {
      const value = await this.read(request, scope, id)
      await this.deps.unitOfWork.writeSnapshot((tx) => this.access(tx, request, scope, true))
      return value
    }
    let failed = false,
      outcome: DecisionFeedSyncRun['outcome'] = null,
      receiptIds: readonly string[] = []
    try {
      const result = await this.deps.runner.run(request, claim.current)
      receiptIds = [
        ...new Set(
          result.sources.flatMap((source) =>
            source.latestReceiptId ? [source.latestReceiptId] : [],
          ),
        ),
      ]
      outcome = result.sources.some((source) =>
        ['blocked', 'retry_due', 'retry_wait'].includes(source.collection),
      )
        ? 'source_error'
        : result.sources.some((source) => source.collection === 'backlog')
          ? 'backlog'
          : 'checked'
    } catch (error) {
      if (
        error instanceof PlatformError &&
        ['FORBIDDEN', 'NOT_FOUND', 'UNAUTHENTICATED'].includes(error.code)
      )
        throw error
      failed = true
    }
    const finished = await this.deps.unitOfWork.writeSnapshot(async (tx) => {
      const actor = await this.access(tx, request, scope, true),
        now = this.now()
      const run = await tx.feedSyncRuns!.finish(scope, id, {
        owner: claim.current.leaseOwner!,
        leaseGeneration: claim.current.leaseGeneration,
        now,
        failed,
        outcome,
        receiptIds,
      })
      if (!run) throw new PlatformError('REVISION_CONFLICT')
      await recordAuditEvent(
        { ...request, actor, now: new Date(now) },
        {
          organizationId: scope.organizationId,
          action: 'enterprise.feed_sync_transitioned',
          targetId: id,
          details: {
            dataMode: scope.dataMode,
            generation: run.leaseGeneration,
            statusCode: failed ? 'FAILED' : 'COMPLETED',
          },
        },
        tx.audit,
      )
      return run
    })
    await this.deps.unitOfWork.writeSnapshot((tx) => this.access(tx, request, scope, true))
    return finished
  }
}
