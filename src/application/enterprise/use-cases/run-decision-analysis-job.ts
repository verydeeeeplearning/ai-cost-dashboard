import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Clock } from '@/application/ports/clock'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  assertEnterpriseTimestamp,
  parseEnterpriseDecimal,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import {
  ANALYSIS_JOB_POLICY,
  ANALYSIS_JOB_LEASE_MS,
  ANALYSIS_JOB_MAX_ATTEMPTS,
  analysisJobRetryAt,
  type DecisionAnalysisJobRevision,
} from '@/domain/enterprise/analysis-job'
import type {
  EnterpriseReadPorts,
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '../ports/enterprise-unit-of-work'
import type {
  DecisionAnalysisInputResolver,
  DecisionAnalysisJobExecutor,
  DecisionAnalysisJobCodec,
  EnqueueDecisionAnalysisJobInput,
} from '../ports/decision-analysis-executor'
import type {
  DecisionAnalysisJobView,
  DecisionAnalysisJobResult,
  DecisionAnalysisOutput,
} from '../dtos/decision-analysis-jobs'

const executionTimeout = Symbol('analysis-execution-timeout')

export class DecisionAnalysisJobs {
  constructor(
    private readonly deps: {
      readonly unitOfWork: EnterpriseUnitOfWork
      readonly resolver: DecisionAnalysisInputResolver
      readonly executor: DecisionAnalysisJobExecutor
      readonly codec: DecisionAnalysisJobCodec
      readonly clock: Clock
      readonly ids: IdGenerator
      readonly hasher: Hasher
    },
  ) {}
  private request(context: RequestContext) {
    const now = this.deps.clock.now()
    assertEnterpriseTimestamp(now, 'now')
    return { ...context, actor: structuredClone(context.actor), now: new Date(now) }
  }
  private async access(tx: EnterpriseReadPorts, context: RequestContext, scope: EnterpriseScope) {
    assertEnterpriseScope(scope)
    if (!tx.workflow || !tx.analysisJobs) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    return tx.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read',
    })
  }
  private async writeAccess(
    tx: EnterpriseTransactionalPorts,
    context: RequestContext,
    scope: EnterpriseScope,
  ) {
    await this.access(tx, context, scope)
    return tx.currentAccess.requireWriteAccess({
      actor: context.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.write',
    })
  }
  private async load(tx: EnterpriseReadPorts, scope: EnterpriseScope, id: string) {
    assertEnterpriseUuid(id)
    const identity = await tx.workflow!.getById(scope, id)
    const revision = identity?.currentRevisionId
      ? await tx.workflow!.getRevision(scope, identity.currentRevisionId)
      : null
    if (!identity || !revision || revision.kind !== 'analysis_job' || revision.schemaVersion !== 2)
      throw new PlatformError('NOT_FOUND')
    return { identity, revision }
  }
  private async view(
    tx: EnterpriseReadPorts,
    revision: DecisionAnalysisJobRevision,
  ): Promise<DecisionAnalysisJobView> {
    const f = revision.fields
    const result =
      f.state === 'completed' ? await tx.analysisJobs!.getResult(revision, revision.entityId) : null
    if (f.state === 'completed' && !result) throw new PlatformError('INTEGRITY_VIOLATION')
    return {
      organizationId: revision.organizationId,
      dataMode: revision.dataMode,
      jobId: revision.entityId,
      state: f.state,
      inputHash: f.inputHash,
      input: f.input,
      attempt: f.attempt,
      maxAttempts: f.maxAttempts,
      availableAt: f.availableAt,
      leaseUntil: f.leaseUntil,
      errorCode: f.errorCode,
      result,
    }
  }
  private async append(
    tx: EnterpriseTransactionalPorts,
    previous: DecisionAnalysisJobRevision,
    fields: DecisionAnalysisJobRevision['fields'],
    context: RequestContext,
  ) {
    const value = {
      ...previous,
      id: this.deps.ids.next(),
      parentRevisionId: previous.id,
      revisionNo: previous.revisionNo + 1,
      fields,
      createdAt: context.now.toISOString(),
      createdBy: context.actor.kind === 'user' ? context.actor.userId : '',
      payloadHash: '0'.repeat(64),
    }
    const { payloadHash: omitted, ...body } = value
    void omitted
    const revision = {
      ...value,
      payloadHash: await this.deps.hasher.sha256Hex(canonicalJson(body)),
    }
    if (
      !(await tx.workflow!.appendRevision(previous, {
        revision,
        expectedRevisionId: previous.id,
        expectedGeneration: previous.revisionNo,
      }))
    )
      throw new PlatformError('REVISION_CONFLICT')
    await recordAuditEvent(
      context,
      {
        organizationId: previous.organizationId,
        action: 'enterprise.analysis_job_transitioned',
        targetId: previous.entityId,
        beforeRevisionId: previous.id,
        afterRevisionId: revision.id,
        details: {
          dataMode: previous.dataMode,
          generation: revision.revisionNo,
          statusCode: fields.state.toUpperCase(),
        },
      },
      tx.audit,
    )
    return revision
  }
  private normalize(input: EnqueueDecisionAnalysisJobInput): EnqueueDecisionAnalysisJobInput {
    assertEnterpriseScope(input.scope)
    if (input.analysisKind === 'supply_chain_comparison') {
      for (const id of [input.commandId, input.caseId, input.expectedCaseRevisionId])
        assertEnterpriseUuid(id)
      const scenarioIds = (input.scenarioIds ?? []).map((id) => {
        assertEnterpriseUuid(id)
        return id.toLowerCase()
      })
      if (
        input.contractVersion !== 'token-supply-chain/1' ||
        !['cash', 'period_cost'].includes(input.expectedCostBasis) ||
        scenarioIds.length > 16 ||
        new Set(scenarioIds).size !== scenarioIds.length
      )
        throw new PlatformError('MALFORMED_REQUEST')
      const { scenarioIds: _requestedScenarioIds, ...request } = structuredClone(input)
      return {
        ...request,
        scope: { ...input.scope, organizationId: input.scope.organizationId.toLowerCase() },
        commandId: input.commandId.toLowerCase(),
        caseId: input.caseId.toLowerCase(),
        expectedCaseRevisionId: input.expectedCaseRevisionId.toLowerCase(),
        ...(input.scenarioIds === undefined ? {} : { scenarioIds: [...scenarioIds] }),
      }
    }
    for (const id of [
      input.commandId,
      input.caseId,
      input.expectedCaseRevisionId,
      input.evaluationRunId,
      ...(input.comparisonEvaluationRunId ? [input.comparisonEvaluationRunId] : []),
      ...(input.axisPolicyPin ? [input.axisPolicyPin.evidenceRevisionId] : []),
    ])
      assertEnterpriseUuid(id)
    return {
      ...structuredClone(input),
      scope: { ...input.scope, organizationId: input.scope.organizationId.toLowerCase() },
      commandId: input.commandId.toLowerCase(),
      caseId: input.caseId.toLowerCase(),
      expectedCaseRevisionId: input.expectedCaseRevisionId.toLowerCase(),
      evaluationRunId: input.evaluationRunId.toLowerCase(),
      ...(input.axisPolicyPin
        ? {
            axisPolicyPin: {
              ...input.axisPolicyPin,
              evidenceRevisionId: input.axisPolicyPin.evidenceRevisionId.toLowerCase(),
            },
          }
        : {}),
      ...(input.comparisonEvaluationRunId
        ? { comparisonEvaluationRunId: input.comparisonEvaluationRunId.toLowerCase() }
        : {}),
      parameters: {
        ...input.parameters,
        values: input.parameters.values.map((value) => parseEnterpriseDecimal(value).toString()),
        searchResolution:
          input.parameters.searchResolution === null
            ? null
            : parseEnterpriseDecimal(input.parameters.searchResolution).toString(),
      },
    }
  }
  private sameRequest(input: EnqueueDecisionAnalysisJobInput, job: DecisionAnalysisJobRevision) {
    const fixed = job.fields.input
    if (input.analysisKind === 'supply_chain_comparison') {
      if (
        fixed.analysisKind !== 'supply_chain_comparison' ||
        fixed.organizationId !== input.scope.organizationId ||
        fixed.dataMode !== input.scope.dataMode ||
        fixed.caseId !== input.caseId ||
        fixed.caseRevisionId !== input.expectedCaseRevisionId ||
        fixed.canonicalInput.caseRevision.costBasis !== input.expectedCostBasis ||
        fixed.scenarioSelection !== (input.scenarioIds === undefined ? 'automatic' : 'explicit') ||
        (input.scenarioIds !== undefined &&
          canonicalJson(fixed.scenarioIds) !== canonicalJson(input.scenarioIds))
      )
        throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
      return
    }
    if (fixed.analysisKind === 'supply_chain_comparison')
      throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
    if (
      fixed.organizationId !== input.scope.organizationId ||
      fixed.dataMode !== input.scope.dataMode ||
      fixed.caseId !== input.caseId ||
      fixed.caseRevisionId !== input.expectedCaseRevisionId ||
      fixed.evaluationRunId !== input.evaluationRunId ||
      fixed.evaluationFingerprint !== input.evaluationFingerprint ||
      fixed.comparisonEvaluationRunId !== (input.comparisonEvaluationRunId ?? null) ||
      fixed.analysisKind !== input.analysisKind ||
      canonicalJson(fixed.parameters) !== canonicalJson(input.parameters) ||
      canonicalJson(fixed.axisPolicyPin ?? null) !== canonicalJson(input.axisPolicyPin ?? null)
    )
      throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
  }
  async enqueue(context: RequestContext, raw: EnqueueDecisionAnalysisJobInput) {
    const input = this.normalize(raw),
      request = this.request(context)
    if (input.scope.dataMode !== 'demo') throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const prior = async (tx: EnterpriseTransactionalPorts) => {
      const actor = await this.writeAccess(tx, request, input.scope)
      const key = `analysis-job/2:${actor.userId}:${input.commandId}`
      const identity = await tx.workflow!.findByNaturalKey(input.scope, 'analysis_job', key)
      if (!identity) return null
      const { revision } = await this.load(tx, input.scope, identity.id)
      this.sameRequest(input, revision)
      await this.deps.resolver.requireAccess(request, revision.fields.input, tx, 'process')
      return { job: await this.view(tx, revision), replayed: true }
    }
    const replay = await this.deps.unitOfWork.writeSnapshot(prior)
    if (replay) return replay
    // 원천 hydrate와 계산은 저장 transaction 밖에서 수행합니다.
    const fixed = this.deps.codec.parseInput(await this.deps.resolver.prepare(request, input))
    const create = async (tx: EnterpriseTransactionalPorts) => {
      const replayed = await prior(tx)
      if (replayed) return replayed
      const actor = await this.writeAccess(tx, request, input.scope)
      await this.deps.resolver.requireAccess(request, fixed, tx, 'process')
      const inputHash = await this.deps.hasher.sha256Hex(canonicalJson(fixed))
      const requestHash = await this.deps.hasher.sha256Hex(
        canonicalJson({ input: fixed, requestedBy: actor.userId }),
      )
      const id = this.deps.ids.next(),
        at = request.now.toISOString()
      const body: Omit<DecisionAnalysisJobRevision, 'payloadHash'> = {
        ...input.scope,
        id: this.deps.ids.next(),
        entityId: id,
        revisionNo: 1,
        parentRevisionId: null,
        schemaVersion: 2,
        createdAt: at,
        createdBy: actor.userId,
        kind: 'analysis_job',
        caseRevisionId: fixed.caseRevisionId,
        evaluationRunId: fixed.evaluationRunId,
        decisionRecordId: null,
        syntheticDependency: input.scope.dataMode === 'demo',
        fields: {
          state: 'queued',
          commandId: input.commandId,
          requestedBy: actor.userId,
          requestHash,
          inputHash,
          input: fixed,
          jobPolicyVersion: ANALYSIS_JOB_POLICY,
          attempt: 0,
          maxAttempts: ANALYSIS_JOB_MAX_ATTEMPTS,
          availableAt: at,
          leaseOwner: null,
          leaseUntil: null,
          leaseGeneration: 0,
          errorCode: null,
          completionLeaseOwner: null,
          resultRef: null,
        },
      }
      const revision = {
        ...body,
        payloadHash: await this.deps.hasher.sha256Hex(canonicalJson(body)),
      }
      this.sameRequest(input, revision)
      await tx.workflow!.insert({
        ...input.scope,
        id,
        kind: 'analysis_job',
        naturalKey: `analysis-job/2:${actor.userId}:${input.commandId}`,
        currentRevisionId: null,
        generation: 0,
        createdBy: actor.userId,
        createdAt: at,
        updatedAt: at,
      })
      if (
        !(await tx.workflow!.appendRevision(input.scope, {
          revision,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }))
      )
        throw new PlatformError('REVISION_CONFLICT')
      await recordAuditEvent(
        request,
        {
          organizationId: input.scope.organizationId,
          action: 'enterprise.analysis_job_requested',
          targetId: id,
          afterRevisionId: revision.id,
          details: {
            dataMode: input.scope.dataMode,
            generation: revision.revisionNo,
            statusCode: 'QUEUED',
          },
        },
        tx.audit,
      )
      return { job: await this.view(tx, revision), replayed: false }
    }
    try {
      return await this.deps.unitOfWork.writeSnapshot(create)
    } catch (error) {
      const concurrent = await this.deps.unitOfWork.writeSnapshot(prior)
      if (concurrent) return concurrent
      throw error
    }
  }
  async read(context: RequestContext, scope: EnterpriseScope, id: string) {
    const work = (tx: EnterpriseReadPorts) => this.readInSnapshot(context, scope, id, tx)
    await this.deps.unitOfWork.readSnapshot(work)
    return this.deps.unitOfWork.readSnapshot(work)
  }
  async readInSnapshot(
    context: RequestContext,
    scope: EnterpriseScope,
    id: string,
    tx: EnterpriseReadPorts,
  ) {
    const request = this.request(context)
    await this.access(tx, request, scope)
    const { revision } = await this.load(tx, scope, id)
    await this.deps.resolver.requireAccess(request, revision.fields.input, tx, 'read')
    return this.view(tx, revision)
  }
  async cancel(context: RequestContext, scope: EnterpriseScope, id: string) {
    await this.deps.unitOfWork.writeSnapshot(async (tx) => {
      const request = this.request(context)
      await this.writeAccess(tx, request, scope)
      const { revision } = await this.load(tx, scope, id)
      await this.deps.resolver.requireAccess(request, revision.fields.input, tx, 'read')
      if (revision.fields.state === 'cancelled') return
      if (revision.fields.state === 'completed' || revision.fields.state === 'failed')
        throw new PlatformError('REVISION_CONFLICT')
      await this.append(
        tx,
        revision,
        {
          ...revision.fields,
          state: 'cancelled',
          leaseOwner: null,
          leaseUntil: null,
          errorCode: 'ANALYSIS_CANCELLED',
        },
        request,
      )
    })
    return this.read(context, scope, id)
  }
  async run(context: RequestContext, scope: EnterpriseScope, id: string, workerId: string) {
    assertEnterpriseUuid(workerId)
    const claim = await this.deps.unitOfWork.writeSnapshot(async (tx) => {
      const request = this.request(context)
      await this.writeAccess(tx, request, scope)
      const { revision } = await this.load(tx, scope, id),
        f = revision.fields
      await this.deps.resolver.requireAccess(request, f.input, tx, 'process')
      if (
        !['queued', 'running'].includes(f.state) ||
        Date.parse(f.availableAt) > request.now.getTime() ||
        (f.leaseUntil && Date.parse(f.leaseUntil) > request.now.getTime())
      )
        return null
      if (f.attempt >= ANALYSIS_JOB_MAX_ATTEMPTS) {
        await this.append(
          tx,
          revision,
          { ...f, state: 'failed', leaseOwner: null, leaseUntil: null, errorCode: 'LEASE_EXPIRED' },
          request,
        )
        return null
      }
      const next = await this.append(
        tx,
        revision,
        {
          ...f,
          state: 'running',
          attempt: f.attempt + 1,
          leaseGeneration: f.leaseGeneration + 1,
          leaseOwner: workerId.toLowerCase(),
          leaseUntil: new Date(request.now.getTime() + ANALYSIS_JOB_LEASE_MS).toISOString(),
          errorCode: null,
        },
        request,
      )
      return { revision: next, context: request }
    })
    if (!claim) return this.read(context, scope, id)
    let output: DecisionAnalysisOutput | null = null,
      errorCode: string | null = null,
      retryable = false,
      timedOut = false
    let timer: ReturnType<typeof setTimeout> | null = null
    try {
      const remaining = Math.max(
        0,
        Math.min(
          ANALYSIS_JOB_LEASE_MS,
          Date.parse(claim.revision.fields.leaseUntil!) - this.request(context).now.getTime(),
        ),
      )
      if (remaining === 0) throw executionTimeout
      const deadline = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(executionTimeout), remaining)
      })
      // 비동기 응답 대기만 제한합니다. 실행 자체의 CPU·IO 중단을 의미하지 않습니다.
      output = await Promise.race([
        Promise.resolve().then(() =>
          this.deps.executor.execute(claim.context, claim.revision.fields.input),
        ),
        deadline,
      ])
    } catch (error) {
      timedOut = error === executionTimeout
      errorCode = timedOut
        ? 'ANALYSIS_EXECUTION_TIMEOUT'
        : error instanceof PlatformError
          ? error.code
          : 'ANALYSIS_EXECUTION_FAILED'
      retryable =
        timedOut ||
        !(error instanceof PlatformError) ||
        ['STORAGE_UNAVAILABLE', 'INTERNAL_ERROR'].includes(error.code)
    } finally {
      if (timer !== null) clearTimeout(timer)
    }
    await this.deps.unitOfWork.writeSnapshot(async (tx) => {
      const request = this.request(context)
      const actor = await this.writeAccess(tx, request, scope)
      const { revision } = await this.load(tx, scope, id),
        f = revision.fields
      await this.deps.resolver.requireAccess(request, f.input, tx, 'process')
      if (
        f.state !== 'running' ||
        f.leaseOwner !== workerId.toLowerCase() ||
        f.leaseGeneration !== claim.revision.fields.leaseGeneration ||
        !f.leaseUntil ||
        (!timedOut && Date.parse(f.leaseUntil) <= request.now.getTime()) ||
        (timedOut &&
          (revision.id !== claim.revision.id || f.leaseUntil !== claim.revision.fields.leaseUntil))
      )
        return
      if (!output) {
        const retry = retryable && f.attempt < ANALYSIS_JOB_MAX_ATTEMPTS
        await this.append(
          tx,
          revision,
          {
            ...f,
            state: retry ? 'queued' : 'failed',
            availableAt: retry
              ? analysisJobRetryAt(request.now.toISOString(), f.attempt)
              : request.now.toISOString(),
            leaseOwner: null,
            leaseUntil: null,
            errorCode,
          },
          request,
        )
        return
      }
      const wireOutput = JSON.parse(JSON.stringify(output)) as DecisionAnalysisOutput
      const body = {
        organizationId: scope.organizationId,
        dataMode: scope.dataMode,
        format: 'ai-cost-dashboard/decision-analysis-job-result',
        version: f.input.analysisKind === 'supply_chain_comparison' ? 2 : 1,
        id: this.deps.ids.next(),
        jobId: id,
        inputHash: f.inputHash,
        engineArtifactHash: f.input.engineArtifactHash,
        analysisKind: f.input.analysisKind,
        output: wireOutput,
        resultHash: await this.deps.hasher.sha256Hex(canonicalJson(wireOutput)),
        createdBy: actor.userId,
        createdAt: request.now.toISOString(),
      }
      const result = this.deps.codec.parseResult({
        ...body,
        payloadHash: await this.deps.hasher.sha256Hex(canonicalJson(body)),
      })
      if (
        result.output.analysisKind !== f.input.analysisKind ||
        result.output.document.engineVersion !== f.input.engineVersion
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const completed = await this.append(
        tx,
        revision,
        {
          ...f,
          state: 'completed',
          leaseOwner: null,
          leaseUntil: null,
          errorCode: null,
          completionLeaseOwner: workerId.toLowerCase(),
          resultRef: { id: result.id, payloadHash: result.payloadHash },
        },
        request,
      )
      await tx.analysisJobs!.insertResult(result, completed)
    })
    return this.read(context, scope, id)
  }
}
