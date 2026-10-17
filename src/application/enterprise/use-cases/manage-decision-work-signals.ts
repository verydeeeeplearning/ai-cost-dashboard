import { advanceWorkItemManagement } from '@/domain/enterprise/decision-work-item'
import { assertEnterpriseWriterEnabled, type EnterpriseCapabilities } from '../capabilities'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import {
  assertEnterpriseScope,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import {
  bundleDecisionWorkSignals,
  reduceDecisionWorkSignalOccurrence,
  type DecisionWorkSignalPolicy,
} from '@/domain/enterprise/decision-work-signal'
import type { LegacyDecisionWorkflowRevision } from '@/domain/enterprise/decision-workflow'
import type {
  ObservationReadPorts,
  ObservationTransactionalPorts,
  EnterpriseObservationUnitOfWork,
} from '../ports/observation-unit-of-work'
import type { StoredDecisionWorkSignal } from '../ports/decision-work-signal-store'
import { enterpriseRevisionHash } from '../revision-hash'
import { ManageDecisionFollowupComparison } from './manage-decision-followup-comparison'
import type { DecisionMonitorCapture } from '../dtos/decision-monitor-samples'
const policyBody = {
  version: 'decision-work-signal/1',
  clearAfterMs: 86400000,
  reopenAfterMs: 86400000,
  maxNormalGapMs: 21600000,
}
export class ManageDecisionWorkSignals {
  constructor(
    private readonly deps: {
      unitOfWork?: EnterpriseObservationUnitOfWork
      capabilities?: EnterpriseCapabilities
      hasher: Hasher
      ids: IdGenerator
      requestNow?: () => Date
    },
  ) {}
  private async policy(condition: {
    id: string
    payloadHash: string
  }): Promise<DecisionWorkSignalPolicy> {
    const body = { ...policyBody, revisionId: condition.id }
    return {
      ...body,
      payloadHash: await this.deps.hasher.sha256Hex(
        canonicalJson({ ...body, conditionPayloadHash: condition.payloadHash }),
      ),
    }
  }
  async requireSourceAccess(
    c: RequestContext,
    scope: EnterpriseScope,
    ids: readonly string[],
    tx: ObservationReadPorts,
    purpose: 'read' | 'process',
    signal?: StoredDecisionWorkSignal,
  ): Promise<{ comparable: boolean; reasonCodes: string[] } | void> {
    assertEnterpriseScope(scope)
    await tx.currentAccess.requireReadAccess({
      actor: c.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read',
    })
    const checked = new Set<string>()
    let comparable = true
    const reasonCodes = new Set<string>()
    for (const id of ids) {
      if (signal?.version === 3) {
        const binding = signal.sampleBindings?.find((b) => b.comparisonId === id)
        if (!binding || !tx.followupComparisons) throw new PlatformError('INTEGRITY_VIOLATION')
        const reader = new ManageDecisionFollowupComparison({
          unitOfWork: {
            readSnapshot: (work) => work(tx.followupComparisons!),
            writeSnapshot: async () => {
              throw new PlatformError('INTEGRITY_VIOLATION')
            },
          },
          hasher: this.deps.hasher,
          ids: this.deps.ids,
          writerEnabled: false,
        })
        const sample = await reader.readSampleInSnapshot(
          c,
          scope,
          { comparisonId: id, metric: binding.metric },
          tx.followupComparisons,
          purpose,
        )
        if (
          sample.sourceComparisonHash !== binding.comparisonHash ||
          sample.economicSampleKey !== binding.economicSampleKey ||
          sample.observedAt !== binding.observedAt ||
          sample.serviceId !== signal.serviceId
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        if (sample.status !== 'calculated') {
          comparable = false
          sample.reasonCodes.forEach((code) => reasonCodes.add(code))
        }
        await tx.observationReferences.require(
          scope,
          signal.serviceId,
          'target_revision',
          signal.targetRevisionId,
          c,
          purpose,
        )
        continue
      }
      const s = await tx.observations.getRevision(scope, 'review_signal', id)
      if (!s || s.recordKind !== 'review_signal') throw new PlatformError('NOT_FOUND')
      const condition = await tx.observations.getRevision(
        scope,
        'review_condition',
        s.conditionRevisionId,
      )
      if (
        !condition ||
        condition.recordKind !== 'review_condition' ||
        condition.serviceId !== s.serviceId ||
        condition.targetRevisionId !== s.targetRevisionId
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const targetKey = `${s.serviceId}:target:${s.targetRevisionId}`
      if (!checked.has(targetKey)) {
        await tx.observationReferences.require(
          scope,
          s.serviceId,
          'target_revision',
          s.targetRevisionId,
          c,
          purpose,
        )
        checked.add(targetKey)
      }
      const evaluationKey = `${s.serviceId}:evaluation:${s.newEvaluationRunId}`
      if (s.newEvaluationRunId && !checked.has(evaluationKey)) {
        await tx.observationReferences.require(
          scope,
          s.serviceId,
          'evaluation_run',
          s.newEvaluationRunId,
          c,
          purpose,
        )
        checked.add(evaluationKey)
      }
    }
    await tx.currentAccess.requireReadAccess({
      actor: c.actor,
      organizationId: scope.organizationId,
      action: purpose === 'read' ? 'enterprise.read' : 'enterprise.write',
      references: tx.observationReferences.requiredReadReferences?.() ?? [],
    })
    return { comparable, reasonCodes: [...reasonCodes].sort() }
  }
  async captureSample(
    c: RequestContext,
    tx: ObservationTransactionalPorts,
    capture: DecisionMonitorCapture,
  ) {
    const prior =
      (await tx.workSignals?.find(capture.monitor, capture.occurrence.bundleKey)) ?? null
    if (
      (prior?.workflowRevisionId ?? null) !== capture.expectedRevisionId ||
      (prior?.generation ?? 0) !== capture.expectedGeneration
    )
      throw new PlatformError('REVISION_CONFLICT')
    const sample = capture.sample
    if (sample.observedAt === null) throw new PlatformError('INTEGRITY_VIOLATION')
    if (prior && prior.version !== 3) throw new PlatformError('INTEGRITY_VIOLATION')
    const sources = [
      ...(prior?.sources ?? []),
      {
        revisionId: sample.sourceComparisonId,
        payloadHash: sample.sourceComparisonHash,
        entityId: sample.sourceComparisonId,
      },
    ].sort((a, b) => a.revisionId.localeCompare(b.revisionId))
    const sampleBindings = [
      ...(prior?.sampleBindings ?? []),
      {
        comparisonId: sample.sourceComparisonId,
        comparisonHash: sample.sourceComparisonHash,
        metric: sample.metric,
        economicSampleKey: sample.economicSampleKey,
        observedAt: sample.observedAt,
      },
    ]
    return this.save(
      c,
      tx,
      {
        organizationId: capture.monitor.organizationId,
        dataMode: capture.monitor.dataMode,
        serviceId: capture.monitor.serviceId,
        targetRevisionId: capture.monitor.targetRevisionId,
        conditionRevisionId: capture.monitor.conditionRevisionId,
        format: 'ai-cost-dashboard/decision-work-signal',
        version: 3,
        monitorId: capture.monitor.id,
        workItemId: prior?.workItemId ?? this.deps.ids.next(),
        syntheticDependency: sample.syntheticDependency,
        causeRevisionId: capture.monitor.targetRevisionId,
        policy: capture.monitor.policy,
        occurrence: capture.occurrence,
        sources,
        sampleBindings,
        ...(prior?.management
          ? {
              management: advanceWorkItemManagement(
                prior.management,
                capture.occurrence.occurrence,
                capture.transition === 'resume',
              ),
            }
          : {}),
        transition: capture.transition,
        notify: capture.notify,
        commandId: null,
        commandHash: null,
      },
      prior,
      capture.restrictionCode,
    )
  }
  private async save(
    c: RequestContext,
    tx: ObservationTransactionalPorts,
    value: Omit<StoredDecisionWorkSignal, 'workflowRevisionId' | 'generation' | 'payloadHash'>,
    prior: StoredDecisionWorkSignal | null,
    restrictionCode?: string,
  ) {
    if (!tx.workSignals || !tx.workflow) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    const head = await tx.workflow.getById(value, value.workItemId)
    const at = c.now.toISOString()
    const actor = await tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: value.organizationId,
      action: 'enterprise.write',
    })
    if (!head)
      await tx.workflow.insert({
        organizationId: value.organizationId,
        dataMode: value.dataMode,
        id: value.workItemId,
        kind: 'work_item',
        naturalKey: value.occurrence.bundleKey,
        currentRevisionId: null,
        generation: 0,
        createdBy: actor.userId,
        createdAt: at,
        updatedAt: at,
      })
    else if (
      head.currentRevisionId !== prior?.workflowRevisionId ||
      head.generation !== prior?.generation
    )
      throw new PlatformError('REVISION_CONFLICT')
    const current = head?.currentRevisionId
      ? await tx.workflow.getRevision(value, head.currentRevisionId)
      : null
    if (current && (current.kind !== 'work_item' || current.schemaVersion !== 1))
      throw new PlatformError('INTEGRITY_VIOLATION')
    const fields =
      current?.kind === 'work_item' && current.schemaVersion === 1 ? current.fields : null
    const revision: Extract<LegacyDecisionWorkflowRevision, { kind: 'work_item' }> = {
      organizationId: value.organizationId,
      dataMode: value.dataMode,
      id: this.deps.ids.next(),
      entityId: value.workItemId,
      revisionNo: (prior?.generation ?? 0) + 1,
      parentRevisionId: prior?.workflowRevisionId ?? null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdAt: at,
      createdBy: actor.userId,
      kind: 'work_item',
      caseRevisionId: null,
      evaluationRunId: null,
      decisionRecordId: null,
      syntheticDependency: value.syntheticDependency,
      fields: {
        state:
          value.management?.stateOverride ??
          (value.occurrence.status === 'cleared'
            ? 'resolved'
            : value.occurrence.status === 'deferred'
              ? 'waiting'
              : fields?.state === 'in_progress'
                ? 'in_progress'
                : 'open'),
        title: fields?.title ?? '고정 원천의 변화 신호 검토',
        ownerRole: fields?.ownerRole ?? 'enterprise-review',
        assigneeUserId: fields?.assigneeUserId ?? null,
        dueAt: fields?.dueAt ?? null,
        deferUntil: value.occurrence.deferUntil,
        reason: restrictionCode
          ? `정상 유지 시간을 재확인합니다. ${restrictionCode}`
          : (fields?.reason ??
            '고정 원천·정책에 따른 변화 신호입니다. 안건 결정·승인을 뜻하지 않습니다.'),
        signalKeys: value.sources.map((s) => s.revisionId),
      },
    }
    const fixed = {
      ...revision,
      payloadHash: await enterpriseRevisionHash(revision, this.deps.hasher),
    }
    if (
      !(await tx.workflow.appendRevision(value, {
        revision: fixed,
        expectedRevisionId: prior?.workflowRevisionId ?? null,
        expectedGeneration: prior?.generation ?? 0,
      }))
    )
      throw new PlatformError('REVISION_CONFLICT')
    const unsigned = {
      ...value,
      workflowRevisionId: fixed.id,
      generation: fixed.revisionNo,
      payloadHash: '0'.repeat(64),
    }
    const stored = {
      ...unsigned,
      payloadHash: await this.deps.hasher.sha256Hex(
        canonicalJson(
          Object.fromEntries(Object.entries(unsigned).filter(([key]) => key !== 'payloadHash')),
        ),
      ),
    }
    await tx.workSignals.append(stored)
    await recordAuditEvent(
      { ...c, actor },
      {
        organizationId: value.organizationId,
        action: 'enterprise.work_signal_changed',
        targetId: value.workItemId,
        beforeRevisionId: prior?.workflowRevisionId ?? null,
        afterRevisionId: fixed.id,
        details: {
          revisionId: fixed.id,
          generation: fixed.revisionNo,
          occurrence: value.occurrence.occurrence,
          transition: value.transition,
          notify: value.notify,
        },
      },
      tx.audit,
    )
    return stored
  }
  /** 원천 저장 명령의 같은 transaction에서만 호출합니다. 클라이언트 수치·판정은 받지 않습니다. */
  async capture(
    c: RequestContext,
    scope: EnterpriseScope,
    sourceRevisionId: string,
    tx: ObservationTransactionalPorts,
    confirmedCorrection: string | null = null,
  ) {
    if (!tx.workSignals || this.deps.capabilities?.decisions === false) return null
    await this.requireSourceAccess(c, scope, [sourceRevisionId], tx, 'process')
    const source = await tx.observations.getRevision(scope, 'review_signal', sourceRevisionId)
    if (!source || source.recordKind !== 'review_signal') throw new PlatformError('NOT_FOUND')
    const condition = await tx.observations.getRevision(
      scope,
      'review_condition',
      source.conditionRevisionId,
    )
    if (!condition || condition.recordKind !== 'review_condition')
      throw new PlatformError('INTEGRITY_VIOLATION')
    const policy = await this.policy(condition)
    const kind = condition.condition.kind
    const causeType =
      kind === 'deadline'
        ? 'deadline'
        : kind === 'evidence_event' && condition.condition.event === 'corrected'
          ? 'evidence_correction'
          : kind === 'metric' &&
              (condition.condition.metric.startsWith('quality') ||
                ['valid_outcomes', 'completion_count'].includes(condition.condition.metric))
            ? 'quality_change'
            : kind === 'metric' && condition.condition.metric.startsWith('cost')
              ? 'cost_change'
              : null
    if (!causeType) return null
    if (causeType === 'evidence_correction' && !confirmedCorrection) return null
    const causeRevisionId =
      confirmedCorrection ?? (kind === 'deadline' ? condition.id : source.targetRevisionId)
    assertEnterpriseUuid(causeRevisionId)
    const data = confirmedCorrection
      ? { event: 'corrected' }
      : ((await tx.observationReferences.reviewData?.(
          c,
          scope,
          source.serviceId,
          source.targetRevisionId,
          condition.condition,
        )) ?? {})
    const bundle = bundleDecisionWorkSignals(
      scope,
      policy,
      [
        {
          ...scope,
          serviceId: source.serviceId,
          targetRevisionId: source.targetRevisionId,
          causeType,
          causeRevisionId,
          source: { revisionId: source.id, payloadHash: source.payloadHash },
          observedAt: source.createdAt,
          syntheticDependency: source.syntheticDependency,
          access: 'accessible',
          severity: confirmedCorrection ? 'major' : 'minor',
          condition: condition.condition,
          data,
          contractRenewalAt: null,
        },
      ],
      c.now.toISOString(),
    ).bundles[0]
    if (!bundle) return null
    const prior = await tx.workSignals.find(scope, bundle.naturalKey)
    if (prior) {
      await this.requireSourceAccess(
        c,
        scope,
        prior.sources.map((s) => s.revisionId),
        tx,
        'process',
        prior,
      )
      if (canonicalJson(prior.policy) !== canonicalJson(policy))
        throw new PlatformError('INTEGRITY_VIOLATION')
      if (await tx.workSignals.hasSource(scope, prior.workItemId, source.id)) return prior
    }
    const reduction = reduceDecisionWorkSignalOccurrence(
      bundle.naturalKey,
      policy,
      prior?.occurrence ?? null,
      {
        source: bundle.sources[0]!,
        observedAt: bundle.observedAt,
        match: bundle.match,
        severity: bundle.severity,
      },
    )
    if (!reduction.state || reduction.action === 'replayed' || reduction.action === 'ignored')
      return prior
    const sources = [
      ...(prior?.sources ?? []).filter((s) => s.entityId !== source.entityId),
      { ...bundle.sources[0]!, entityId: source.entityId },
    ].sort((a, b) => a.revisionId.localeCompare(b.revisionId))
    return this.save(
      c,
      tx,
      {
        ...scope,
        format: 'ai-cost-dashboard/decision-work-signal',
        version: prior?.version ?? 1,
        ...(prior?.management
          ? {
              management: advanceWorkItemManagement(
                prior.management,
                reduction.state.occurrence,
                reduction.action === 'resume',
              ),
            }
          : {}),
        workItemId: prior?.workItemId ?? this.deps.ids.next(),
        syntheticDependency: bundle.syntheticDependency || prior?.syntheticDependency === true,
        serviceId: source.serviceId,
        targetRevisionId: source.targetRevisionId,
        conditionRevisionId: condition.id,
        causeRevisionId,
        policy,
        occurrence: reduction.state,
        sources,
        transition: reduction.action,
        notify: reduction.notify,
        commandId: null,
        commandHash: null,
      },
      prior,
    )
  }
  async defer(
    c: RequestContext,
    input: {
      scope: EnterpriseScope
      workItemId: string
      expectedRevisionId: string
      expectedGeneration: number
      deferUntil: string
      commandId: string
    },
    transaction?: ObservationTransactionalPorts | null,
  ) {
    if (!this.deps.capabilities) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'decisions')
    assertEnterpriseUuid(input.commandId)
    assertEnterpriseTimestamp(input.deferUntil, 'deferUntil')
    if (Date.parse(input.deferUntil) <= c.now.getTime())
      throw new PlatformError('VALIDATION_FAILED')
    const work = async (tx: ObservationTransactionalPorts) => {
      const prior = await tx.workSignals?.get(input.scope, input.workItemId)
      if (!prior) throw new PlatformError('NOT_FOUND')
      await this.requireSourceAccess(
        c,
        input.scope,
        prior.sources.map((s) => s.revisionId),
        tx,
        'process',
        prior,
      )
      await tx.currentAccess.requireWriteAccess({
        actor: c.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.write',
      })
      const commandHash = await this.deps.hasher.sha256Hex(canonicalJson(input))
      if (prior.commandId === input.commandId) {
        if (prior.commandHash !== commandHash) throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
        return prior
      }
      if (
        prior.workflowRevisionId !== input.expectedRevisionId ||
        prior.generation !== input.expectedGeneration
      )
        throw new PlatformError('REVISION_CONFLICT')
      if (
        prior.occurrence.status === 'cleared' ||
        (prior.management?.stateOverride &&
          ['resolved', 'dismissed'].includes(prior.management.stateOverride))
      )
        throw new PlatformError('INVALID_CHANGE_SET_TRANSITION')
      return this.save(
        c,
        tx,
        {
          ...prior,
          ...(prior.version === 2 || prior.version === 3
            ? {
                management: {
                  stateOverride: 'waiting' as const,
                  occurrence: prior.occurrence.occurrence,
                  commandId: input.commandId,
                  commandHash,
                },
              }
            : {}),
          occurrence: { ...prior.occurrence, status: 'deferred', deferUntil: input.deferUntil },
          transition: 'defer',
          notify: false,
          commandId: input.commandId,
          commandHash,
        },
        prior,
      )
    }
    if (transaction) return work(transaction)
    if (!this.deps.unitOfWork) throw new PlatformError('INTEGRITY_VIOLATION')
    return this.deps.unitOfWork.writeSnapshot(work)
  }
  async authorizeReplay(
    c: RequestContext,
    input: { scope: EnterpriseScope; workItemId: string },
    tx: ObservationTransactionalPorts,
  ) {
    if (!this.deps.capabilities) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'decisions')
    const v = await tx.workSignals?.get(input.scope, input.workItemId)
    if (!v) throw new PlatformError('NOT_FOUND')
    await tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.write',
    })
    await this.requireSourceAccess(
      c,
      input.scope,
      v.sources.map((s) => s.revisionId),
      tx,
      'process',
      v,
    )
  }
  async read(c: RequestContext, input: { scope: EnterpriseScope; workItemId: string }) {
    const check = async (tx: ObservationReadPorts, context: RequestContext = c) => {
      const v = await tx.workSignals?.get(input.scope, input.workItemId)
      if (!v) throw new PlatformError('NOT_FOUND')
      await this.requireSourceAccess(
        context,
        input.scope,
        v.sources.map((s) => s.revisionId),
        tx,
        'read',
        v,
      )
      return v
    }
    if (!this.deps.unitOfWork) throw new PlatformError('INTEGRITY_VIOLATION')
    const first = await this.deps.unitOfWork.readSnapshot(check),
      second = await this.deps.unitOfWork.readSnapshot((tx) =>
        check(tx, { ...c, now: this.deps.requestNow?.() ?? c.now }),
      )
    if (first.payloadHash !== second.payloadHash) throw new PlatformError('FINGERPRINT_CHANGED')
    return second
  }
}
