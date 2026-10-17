import { InvalidInputError } from '@/domain/errors/domain-error'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { assertEnterpriseUuid, assertEnterpriseTimestamp } from '@/domain/enterprise/context'
import { ORGANIZATION_ROLES } from '@/domain/platform/access/roles'
import {
  validateWorkItemTransition,
  workItemPriority,
} from '@/domain/enterprise/decision-work-item'
import type { LegacyDecisionWorkflowRevision } from '@/domain/enterprise/decision-workflow'
import type {
  ObservationReadPorts,
  ObservationTransactionalPorts,
  EnterpriseObservationUnitOfWork,
} from '../ports/observation-unit-of-work'
import type { StoredDecisionWorkSignal } from '../ports/decision-work-signal-store'
import type {
  DecisionWorkItemDto,
  DecisionWorkItemListDto,
  DecisionWorkItemFilter,
  ManageDecisionWorkItemInput,
} from '../dtos/decision-work-items'
import { enterpriseRevisionHash } from '../revision-hash'
import { assertEnterpriseWriterEnabled, type EnterpriseCapabilities } from '../capabilities'
import { ManageDecisionWorkSignals } from './manage-decision-work-signals'
type Revision = Extract<LegacyDecisionWorkflowRevision, { kind: 'work_item' }>
export interface DecisionWorkItemListInput {
  readonly scope: EnterpriseScope
  readonly filter?: DecisionWorkItemFilter
  readonly limit?: number
  readonly cursor?: string
  readonly asOf?: string
}
export class ManageDecisionWorkItems {
  constructor(
    private readonly deps: {
      unitOfWork: EnterpriseObservationUnitOfWork
      hasher: Hasher
      ids: IdGenerator
      capabilities: EnterpriseCapabilities
      requestNow?: () => Date
    },
  ) {}
  private signals() {
    return new ManageDecisionWorkSignals(this.deps)
  }
  private async loaded(
    tx: ObservationReadPorts,
    scope: EnterpriseScope,
    id: string,
    revisionId?: string,
  ) {
    const identity = await tx.workflow?.getById(scope, id),
      revision =
        (revisionId ?? identity?.currentRevisionId)
          ? await tx.workflow?.getRevision(scope, revisionId ?? identity!.currentRevisionId!)
          : null
    if (
      !identity ||
      !revision ||
      identity.kind !== 'work_item' ||
      revision.kind !== 'work_item' ||
      revision.schemaVersion !== 1 ||
      revision.entityId !== id
    )
      throw new PlatformError('NOT_FOUND')
    const signal = (await tx.workSignals?.getRevision(scope, revision.id)) ?? null
    return { identity, revision, signal }
  }
  private async sourceAccess(
    c: RequestContext,
    tx: ObservationReadPorts,
    revision: Revision,
    signal: StoredDecisionWorkSignal | null,
    purpose: 'read' | 'process',
  ) {
    if (signal)
      return this.signals().requireSourceAccess(
        c,
        signal,
        signal.sources.map((s) => s.revisionId),
        tx,
        purpose,
        signal,
      )
    if (revision.caseRevisionId) {
      const item = await tx.cases.getRevision(revision, revision.caseRevisionId)
      if (!item || item.targets.length === 0 || item.targets.some((t) => t.type !== 'service'))
        throw new PlatformError('VALIDATION_REQUIRED')
      for (const target of item.targets)
        if (target.type === 'service')
          await tx.observationReferences.require(
            revision,
            target.serviceId,
            'target_revision',
            revision.evaluationRunId ?? revision.caseRevisionId,
            c,
            purpose,
          )
    }
  }
  private denied(error: unknown) {
    return (
      error instanceof PlatformError &&
      [
        'FORBIDDEN',
        'EVIDENCE_ACCESS_REVOKED',
        'VALIDATION_BLOCKED',
        'VALIDATION_REQUIRED',
        'NOT_FOUND',
      ].includes(error.code)
    )
  }
  private async reviewTarget(tx: ObservationReadPorts, revision: Revision) {
    if (!revision.caseRevisionId || !revision.evaluationRunId)
      throw new PlatformError('VALIDATION_REQUIRED')
    const evaluation =
      (await tx.evaluations.getWorkflowById(revision, revision.evaluationRunId)) ??
      (await tx.evaluations.getById(revision, revision.evaluationRunId)) ??
      (await tx.evaluations.getSupplyChainById?.(revision, revision.evaluationRunId))
    const item = await tx.cases.getRevision(revision, revision.caseRevisionId)
    if (!evaluation || evaluation.caseRevisionId !== revision.caseRevisionId || !item)
      throw new PlatformError('VALIDATION_REQUIRED')
    if (evaluation.document.format === 'ai-cost-dashboard/token-supply-chain-evaluation') {
      const fixed = evaluation.document.result.context
      if (
        fixed.organizationId !== revision.organizationId ||
        fixed.dataMode !== revision.dataMode ||
        fixed.caseId !== item.entityId ||
        fixed.caseRevisionId !== item.id ||
        evaluation.document.inputManifest.input.caseId !== item.entityId
      )
        throw new PlatformError('VALIDATION_REQUIRED')
    }
    const target = item.targets.length === 1 ? item.targets[0] : null
    return target?.type === 'service'
      ? { serviceId: target.serviceId, targetRevisionId: evaluation.id }
      : null
  }
  private async project(
    c: RequestContext,
    tx: ObservationReadPorts,
    revision: Revision,
    signal: StoredDecisionWorkSignal | null,
    asOf: string,
    options: Awaited<ReturnType<NonNullable<ObservationReadPorts['workItems']>['assignees']>>,
    naturalKey: string,
  ): Promise<DecisionWorkItemDto> {
    const managementKind = naturalKey.startsWith('review-request:') ? 'review_request' : 'work_item'
    let reviewTarget: { serviceId: string; targetRevisionId: string } | null = null
    const sources: DecisionWorkItemDto['sources'][number][] = [],
      known = signal?.sources ?? []
    let sourceEligible = true
    for (const ref of known) {
      try {
        const eligibility = await this.signals().requireSourceAccess(
          c,
          revision,
          [ref.revisionId],
          {
            ...tx,
            observationReferences:
              tx.observationReferences.isolated?.() ?? tx.observationReferences,
          },
          'read',
          signal ?? undefined,
        )
        if (eligibility && !eligibility.comparable) sourceEligible = false
        if (signal?.version === 3) {
          sources.push({
            revisionId: ref.revisionId,
            entityId: ref.entityId,
            newEvaluationRunId: null,
          })
          continue
        }
        const row = await tx.observations.getRevision(revision, 'review_signal', ref.revisionId)
        if (!row || row.recordKind !== 'review_signal' || row.payloadHash !== ref.payloadHash)
          throw new PlatformError('INTEGRITY_VIOLATION')
        sources.push({
          revisionId: row.id,
          entityId: row.entityId,
          newEvaluationRunId: row.newEvaluationRunId,
        })
      } catch (error) {
        if (!this.denied(error)) throw error
      }
    }
    let complete = known.length === sources.length
    if (!signal) {
      try {
        await this.sourceAccess(
          c,
          {
            ...tx,
            observationReferences:
              tx.observationReferences.isolated?.() ?? tx.observationReferences,
          },
          revision,
          null,
          'read',
        )
        if (managementKind === 'review_request')
          reviewTarget = await this.reviewTarget(tx, revision)
      } catch (error) {
        if (!this.denied(error)) throw error
        complete = false
      }
    }
    const sourcesVisibility = complete ? 'complete' : sources.length ? 'partial' : 'restricted'
    let canManage =
      this.deps.capabilities.decisions && managementKind === 'work_item' && sourceEligible
    if (canManage) {
      try {
        await tx.currentAccess.requireReadAccess({
          actor: c.actor,
          organizationId: revision.organizationId,
          action: 'enterprise.write',
        })
        await this.sourceAccess(c, tx, revision, signal, 'process')
      } catch (error) {
        if (!this.denied(error)) throw error
        canManage = false
      }
    }
    const occurrence =
      complete && signal
        ? {
            status: signal.occurrence.status,
            occurrence: signal.occurrence.occurrence,
            match: sourceEligible ? signal.occurrence.lastSample.match : ('undetermined' as const),
            severity: signal.occurrence.lastSample.severity,
          }
        : null
    const priority = workItemPriority({
      id: revision.entityId,
      state: revision.fields.state,
      dueAt: revision.fields.dueAt,
      policyRisk:
        complete && signal
          ? signal.occurrence.lastSample.severity === 'major' &&
            signal.occurrence.lastSample.match === 'matched'
          : null,
      now: asOf,
    })
    return {
      workItemId: revision.entityId,
      revisionId: revision.id,
      generation: revision.revisionNo,
      state: revision.fields.state,
      title: complete ? revision.fields.title : '자료 접근이 제한된 작업',
      ownerRole: revision.fields.ownerRole,
      assigneeUserId: revision.fields.assigneeUserId,
      assignmentStatus:
        revision.fields.assigneeUserId === null
          ? 'role_unassigned'
          : options.users.some((u) => u.userId === revision.fields.assigneeUserId)
            ? 'assigned'
            : 'assignee_inactive',
      dueAt: revision.fields.dueAt,
      deferUntil: revision.fields.deferUntil,
      reason: complete
        ? sourceEligible
          ? revision.fields.reason
          : '현재 고정 원천의 판정이 미확인입니다. 저장된 발생 이력을 표시합니다.'
        : '현재 접근 가능한 원천만 표시합니다.',
      serviceId: sources.length && signal ? signal.serviceId : (reviewTarget?.serviceId ?? null),
      targetRevisionId:
        sources.length && signal
          ? signal.targetRevisionId
          : (reviewTarget?.targetRevisionId ?? null),
      occurrence,
      sources,
      sourcesVisibility,
      priority: { tier: priority.tier, reasonCodes: priority.reasonCodes, impact: null },
      syntheticDependency: revision.syntheticDependency,
      canManage,
      managementKind,
    }
  }
  async listInSnapshot(
    c: RequestContext,
    input: DecisionWorkItemListInput,
    tx: ObservationReadPorts,
  ): Promise<DecisionWorkItemListDto> {
    const actor = await tx.currentAccess.requireReadAccess({
      actor: c.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.read',
    })
    if (!tx.workItems) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    const limit = input.limit ?? 25,
      filter = input.filter ?? 'all'
    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 50 ||
      !['all', 'mine', 'unassigned', 'overdue'].includes(filter)
    )
      throw new PlatformError('MALFORMED_REQUEST')
    let cursor: {
      organizationId: string
      dataMode: string
      filter: string
      asOf: string
      fingerprint: string
      afterId: string
    } | null = null
    if (input.cursor) {
      if (input.cursor.length > 4096) throw new PlatformError('MALFORMED_REQUEST')
      try {
        cursor = JSON.parse(input.cursor)
      } catch {
        throw new PlatformError('MALFORMED_REQUEST')
      }
      if (
        !cursor ||
        typeof cursor !== 'object' ||
        Array.isArray(cursor) ||
        Object.keys(cursor).sort().join(',') !==
          ['organizationId', 'dataMode', 'filter', 'asOf', 'fingerprint', 'afterId']
            .sort()
            .join(',') ||
        Object.values(cursor).some((v) => typeof v !== 'string') ||
        !/^([a-f0-9]{64})$/.test(cursor.fingerprint) ||
        cursor.organizationId !== input.scope.organizationId ||
        cursor.dataMode !== input.scope.dataMode ||
        cursor.filter !== filter
      )
        throw new PlatformError('MALFORMED_REQUEST')
      assertEnterpriseUuid(cursor.afterId)
      assertEnterpriseTimestamp(cursor.asOf, 'cursor.asOf')
    }
    const asOf = cursor?.asOf ?? input.asOf ?? c.now.toISOString()
    assertEnterpriseTimestamp(asOf, 'asOf')
    if (Date.parse(asOf) > c.now.getTime() || c.now.getTime() - Date.parse(asOf) > 900000)
      throw new PlatformError('FINGERPRINT_CHANGED')
    const options = await tx.workItems.assignees(input.scope),
      rows = await tx.workItems.scan(input.scope),
      all: DecisionWorkItemDto[] = []
    await tx.workItems.prepareListReferences?.(
      input.scope,
      rows.map((row) => row.revision),
    )
    for (const row of rows)
      all.push(
        await this.project(
          c,
          tx,
          row.revision,
          (await tx.workSignals?.getRevision(input.scope, row.revision.id)) ?? null,
          asOf,
          options,
          row.identity.naturalKey,
        ),
      )
    all.sort(
      (a, b) =>
        a.priority.tier - b.priority.tier ||
        (a.dueAt ? Date.parse(a.dueAt) : Number.MAX_SAFE_INTEGER) -
          (b.dueAt ? Date.parse(b.dueAt) : Number.MAX_SAFE_INTEGER) ||
        a.workItemId.localeCompare(b.workItemId),
    )
    const summary = {
      scope: 'authorized_work_items' as const,
      all: all.length,
      mine: all.filter((i) => i.assigneeUserId === actor.userId).length,
      unassigned: all.filter((i) => i.assignmentStatus !== 'assigned').length,
      overdue: all.filter((i) => i.priority.tier === 0).length,
    }
    const fingerprint = await this.deps.hasher.sha256Hex(
      canonicalJson({ scope: input.scope, asOf, all, options }),
    )
    if (cursor && cursor.fingerprint !== fingerprint) throw new PlatformError('FINGERPRINT_CHANGED')
    const filtered = all.filter(
      (i) =>
        filter === 'all' ||
        (filter === 'mine' && i.assigneeUserId === actor.userId) ||
        (filter === 'unassigned' && i.assignmentStatus !== 'assigned') ||
        (filter === 'overdue' && i.priority.tier === 0),
    )
    const after = cursor ? filtered.findIndex((i) => i.workItemId === cursor!.afterId) : -1
    if (cursor && after < 0) throw new PlatformError('FINGERPRINT_CHANGED')
    const items = filtered.slice(after + 1, after + 1 + limit),
      hasMore = filtered.length > after + 1 + limit
    return {
      items,
      nextCursor: hasMore
        ? canonicalJson({
            organizationId: input.scope.organizationId,
            dataMode: input.scope.dataMode,
            filter,
            asOf,
            fingerprint,
            afterId: items.at(-1)!.workItemId,
          })
        : null,
      asOf,
      fingerprint,
      assigneeOptions: options,
      summary,
      coverage: {
        scope: 'authorized_work_items',
        complete: all.every((i) => i.sourcesVisibility === 'complete'),
        maximumScanned: 500,
      },
    }
  }
  async revalidateListInSnapshot(
    c: RequestContext,
    input: DecisionWorkItemListInput,
    previous: DecisionWorkItemListDto,
    tx: ObservationReadPorts,
  ) {
    const current = await this.listInSnapshot(c, { ...input, asOf: previous.asOf }, tx)
    if (current.fingerprint !== previous.fingerprint) throw new PlatformError('FINGERPRINT_CHANGED')
    return current
  }
  async list(c: RequestContext, input: DecisionWorkItemListInput) {
    const first = await this.deps.unitOfWork.readSnapshot((tx) => this.listInSnapshot(c, input, tx))
    return this.deps.unitOfWork.readSnapshot((tx) =>
      this.revalidateListInSnapshot(
        { ...c, now: this.deps.requestNow?.() ?? c.now },
        input,
        first,
        tx,
      ),
    )
  }
  async read(c: RequestContext, input: { scope: EnterpriseScope; workItemId: string }) {
    const work = async (tx: ObservationReadPorts, context: RequestContext = c) => {
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.read',
      })
      if (!tx.workItems) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      const row = await this.loaded(tx, input.scope, input.workItemId)
      const assigneeOptions = await tx.workItems.assignees(input.scope)
      return {
        item: await this.project(
          context,
          tx,
          row.revision,
          row.signal,
          context.now.toISOString(),
          assigneeOptions,
          row.identity.naturalKey,
        ),
        assigneeOptions,
      }
    }
    const first = await this.deps.unitOfWork.readSnapshot(work),
      second = await this.deps.unitOfWork.readSnapshot((tx) =>
        work(tx, { ...c, now: this.deps.requestNow?.() ?? c.now }),
      )
    if (canonicalJson(first) !== canonicalJson(second))
      throw new PlatformError('FINGERPRINT_CHANGED')
    return second
  }
  async authorizeReplay(
    c: RequestContext,
    input: { scope: EnterpriseScope; workItemId: string },
    tx: ObservationTransactionalPorts,
  ) {
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'decisions')
    await tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.write',
    })
    const row = await this.loaded(tx, input.scope, input.workItemId)
    if (row.identity.naturalKey.startsWith('review-request:')) throw new PlatformError('FORBIDDEN')
    await this.sourceAccess(c, tx, row.revision, row.signal, 'process')
  }
  async manage(
    c: RequestContext,
    input: ManageDecisionWorkItemInput,
    transaction?: ObservationTransactionalPorts | null,
  ) {
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'decisions')
    assertEnterpriseUuid(input.commandId)
    if (!input.reason.trim() || input.reason.length > 2000)
      throw new PlatformError('VALIDATION_FAILED')
    const command = { ...input.command }
    if (command.kind === 'due' && command.dueAt !== null) {
      assertEnterpriseTimestamp(command.dueAt, 'dueAt')
      command.dueAt = new Date(command.dueAt).toISOString()
    }
    if (command.kind === 'defer') {
      assertEnterpriseTimestamp(command.deferUntil, 'deferUntil')
      command.deferUntil = new Date(command.deferUntil).toISOString()
    }
    const work = async (tx: ObservationTransactionalPorts) => {
      if (!tx.workItems || !tx.workflow) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      const preActor = await tx.currentAccess.requireReadAccess({
        actor: c.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.write',
      })
      if (command.kind === 'assign')
        await tx.workItems.lockAssignmentUsers(input.scope, [
          preActor.userId,
          ...(command.assigneeUserId ? [command.assigneeUserId] : []),
        ])
      const actor = await tx.currentAccess.requireWriteAccess({
        actor: c.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.write',
      })
      const current = await this.loaded(tx, input.scope, input.workItemId)
      if (current.identity.naturalKey.startsWith('review-request:'))
        throw new PlatformError('FORBIDDEN')
      await this.sourceAccess(c, tx, current.revision, current.signal, 'process')
      const commandHash = await this.deps.hasher.sha256Hex(
        canonicalJson({ ...input, command, actorId: actor.userId }),
      )
      const receipt = await tx.workItems.getCommand(input.scope, input.workItemId, input.commandId)
      if (receipt) {
        if (receipt.commandHash !== commandHash) throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
        const row = await this.loaded(tx, input.scope, input.workItemId, receipt.workflowRevisionId)
        await this.sourceAccess(c, tx, row.revision, row.signal, 'process')
        const assigneeOptions = await tx.workItems.assignees(input.scope)
        return {
          item: await this.project(
            c,
            tx,
            row.revision,
            row.signal,
            c.now.toISOString(),
            assigneeOptions,
            row.identity.naturalKey,
          ),
          assigneeOptions,
        }
      }
      if (
        current.identity.currentRevisionId !== input.expectedRevisionId ||
        current.identity.generation !== input.expectedGeneration
      )
        throw new PlatformError('REVISION_CONFLICT')
      try {
        validateWorkItemTransition(current.revision.fields.state, command, c.now.toISOString())
      } catch (error) {
        if (error instanceof InvalidInputError && error.field === 'workItem')
          throw new PlatformError('INVALID_CHANGE_SET_TRANSITION')
        throw error
      }
      const fields = { ...current.revision.fields, reason: input.reason }
      if (command.kind === 'assign') {
        if (![...ORGANIZATION_ROLES, 'enterprise-review'].includes(command.ownerRole))
          throw new PlatformError('VALIDATION_REQUIRED')
        if (command.assigneeUserId)
          await tx.workItems.requireActiveAssignee(
            input.scope,
            command.assigneeUserId,
            command.ownerRole,
          )
        fields.ownerRole = command.ownerRole
        fields.assigneeUserId = command.assigneeUserId
      }
      if (command.kind === 'due') fields.dueAt = command.dueAt
      if (command.kind === 'state') {
        fields.state = command.state
        fields.deferUntil = null
      }
      if (command.kind === 'defer') {
        if (current.signal?.occurrence.status === 'cleared')
          throw new PlatformError('INVALID_CHANGE_SET_TRANSITION')
        fields.state = 'waiting'
        fields.deferUntil = command.deferUntil
      }
      const unsigned = {
        ...current.revision,
        id: this.deps.ids.next(),
        revisionNo: current.identity.generation + 1,
        parentRevisionId: current.revision.id,
        payloadHash: '0'.repeat(64),
        createdAt: c.now.toISOString(),
        createdBy: actor.userId,
        fields,
      }
      const revision = {
        ...unsigned,
        payloadHash: await enterpriseRevisionHash(unsigned, this.deps.hasher),
      }
      if (
        !(await tx.workflow.appendRevision(input.scope, {
          revision,
          expectedRevisionId: input.expectedRevisionId,
          expectedGeneration: input.expectedGeneration,
        }))
      )
        throw new PlatformError('REVISION_CONFLICT')
      if (current.signal) {
        const prior = current.signal,
          override =
            command.kind === 'state'
              ? command.state
              : command.kind === 'defer'
                ? 'waiting'
                : (prior.management?.stateOverride ?? null)
        const occurrence = { ...prior.occurrence }
        if (command.kind === 'defer') {
          occurrence.status = 'deferred'
          occurrence.deferUntil = command.deferUntil
          occurrence.clearedAt = null
        } else if (
          command.kind === 'state' &&
          ['open', 'in_progress'].includes(command.state) &&
          occurrence.status === 'deferred'
        ) {
          occurrence.status = 'active'
          occurrence.deferUntil = null
        }
        const value: StoredDecisionWorkSignal = {
          ...prior,
          version: prior.version === 3 ? 3 : 2,
          workflowRevisionId: revision.id,
          generation: revision.revisionNo,
          occurrence,
          management: {
            stateOverride: override,
            occurrence: occurrence.occurrence,
            commandId: input.commandId,
            commandHash,
          },
          transition: 'manage',
          notify: false,
          commandId: input.commandId,
          commandHash,
          payloadHash: '0'.repeat(64),
        }
        const { payloadHash, ...body } = value
        void payloadHash
        await tx.workSignals!.append({
          ...value,
          payloadHash: await this.deps.hasher.sha256Hex(canonicalJson(body)),
        })
      }
      await tx.workItems.saveCommand(input.scope, {
        workItemId: input.workItemId,
        commandId: input.commandId,
        commandHash,
        workflowRevisionId: revision.id,
        actorId: actor.userId,
        createdAt: revision.createdAt,
      })
      await recordAuditEvent(
        { ...c, actor },
        {
          organizationId: input.scope.organizationId,
          action: 'enterprise.work_item_managed',
          targetId: input.workItemId,
          beforeRevisionId: current.revision.id,
          afterRevisionId: revision.id,
          details: {
            revisionId: revision.id,
            generation: revision.revisionNo,
            commandKind: command.kind,
          },
        },
        tx.audit,
      )
      const assigneeOptions = await tx.workItems.assignees(input.scope)
      return {
        item: await this.project(
          c,
          tx,
          revision,
          current.signal ? await tx.workSignals!.get(input.scope, input.workItemId) : null,
          c.now.toISOString(),
          assigneeOptions,
          current.identity.naturalKey,
        ),
        assigneeOptions,
      }
    }
    return transaction ? work(transaction) : this.deps.unitOfWork.writeSnapshot(work)
  }
}
