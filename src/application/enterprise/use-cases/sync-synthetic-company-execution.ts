import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { Decimal } from '@/domain/value-objects/decimal'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { CapturedDecisionFact } from '../ports/decision-fact-repository'
import type { ObservationTransactionalPorts } from '../ports/observation-unit-of-work'
import type {
  SyncSyntheticCompanyInput,
  SyncSyntheticCompanyResult,
  SyntheticCompanyExecutionReceipt,
} from '../dtos/synthetic-company-sync'
import type { SyntheticCompanySettingsView } from '../dtos/synthetic-company-settings'
import { syntheticCompanySelectionOf } from '../dtos/synthetic-company-settings'
import type { DecisionExecutionView } from '../dtos/decision-execution-plan'
import type { CreateDecisionFollowupComparison } from '../dtos/decision-followup-comparison'
import type { DecisionApplicationCoverageFeedEntry } from '../dtos/decision-application-coverage'
import {
  PrepareSyntheticCompanySettings,
  type SyntheticCompanySettingsDependencies,
} from './prepare-synthetic-company-settings'
import { ManageDecisionExecution } from './manage-decision-execution'
import { ManageDecisionFollowupComparison } from './manage-decision-followup-comparison'
import { RecordDecisionApplicationCoverage } from './record-decision-application-coverage'
import { assertEnterpriseWriterEnabled } from '../capabilities'
import { SYNTHETIC_COMPANY_PIPELINE_SLOT } from '../ports/synthetic-company-registry'
import { decisionFactDataReferences } from '../decision-fact-access'

export type SyntheticCompanyComparisonSources = Pick<
  CreateDecisionFollowupComparison,
  | 'adjustedPlanLedgerRevisionId'
  | 'actualCostLedgerRevisionId'
  | 'adjustedOutcomeDatasetRevisionId'
  | 'actualOutcomeDatasetRevisionId'
  | 'adjustedLaborDatasetRevisionId'
  | 'actualLaborDatasetRevisionId'
>
export interface SyntheticCompanyExecutionDependencies extends SyntheticCompanySettingsDependencies {
  readonly evaluateArrival?: (
    c: RequestContext,
    input: SyncSyntheticCompanyInput,
    tx: ObservationTransactionalPorts,
  ) => Promise<void>
  readonly refreshSource?: (
    c: RequestContext,
    settings: SyntheticCompanySettingsView,
    tx: ObservationTransactionalPorts,
  ) => Promise<SyncSyntheticCompanyResult['sourceRefresh']>
  readonly comparisonSources: (
    c: RequestContext,
    settings: SyntheticCompanySettingsView,
    execution: DecisionExecutionView,
    fact: CapturedDecisionFact,
    tx: ObservationTransactionalPorts,
  ) => Promise<SyntheticCompanyComparisonSources>
}
/** 실제로 저장된 합성 execution fact만 정상 명령의 증거로 소비합니다. 승인·기한은 적용 사실이 아닙니다. */
export class SyncSyntheticCompanyExecution {
  private readonly settings: PrepareSyntheticCompanySettings
  constructor(private readonly deps: SyntheticCompanyExecutionDependencies) {
    this.settings = new PrepareSyntheticCompanySettings(deps)
  }
  async authorizeReplay(
    c: RequestContext,
    input: SyncSyntheticCompanyInput,
    tx: ObservationTransactionalPorts,
  ) {
    await this.settings.authorizeReplay(c, input, tx)
    await this.requireObservationAccess(c, input, tx)
  }
  private async requireObservationAccess(
    c: RequestContext,
    scope: EnterpriseScope,
    tx: ObservationTransactionalPorts,
  ) {
    await tx.currentAccess.requireReadAccess({
      actor: c.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.write',
      references: decisionFactDataReferences(scope, ['billing', 'outcome', 'labor', 'execution']),
    })
  }
  private async planId(settings: SyntheticCompanySettingsView) {
    const h = await this.deps.evidence.hasher.sha256Hex(
      `synthetic-company-execution/1:${settings.evidenceRevisionId}`,
    )
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
  }
  private async facts(
    c: RequestContext,
    settings: SyntheticCompanySettingsView,
    tx: ObservationTransactionalPorts,
  ) {
    const binding = settings.settings.profile.feedBinding
    if (!binding || !tx.facts) return []
    const candidates = await tx.facts.listServiceCandidates(settings.settings, binding.sourceId, {
      serviceKey: binding.serviceKey,
      period: settings.settings.profile.commercial.period,
      kinds: ['execution'],
      limit: 129,
    })
    if (candidates.length === 129)
      throw new PlatformError('VALIDATION_BLOCKED', 'SYNTHETIC_EXECUTION_FEED_LIMIT')
    const result: CapturedDecisionFact[] = []
    for (const fact of candidates) {
      if (
        fact.kind !== 'execution' ||
        fact.data.executionKey !== binding.executionKey ||
        fact.data.decisionExternalKey !== binding.decisionExternalKey
      )
        continue
      if (
        !fact.syntheticDependency ||
        fact.sourceKind !== 'synthetic_fixture' ||
        Date.parse(fact.observedAt) > c.now.getTime()
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const lineage = await tx.facts.readLineage(settings.settings, binding.sourceId, {
        sourceRecordKey: fact.sourceRecordKey,
        sourceRevision: fact.sourceRevision,
      })
      if (!lineage || ['pending', 'conflicted'].includes(lineage.state))
        throw new PlatformError('VALIDATION_BLOCKED', 'SYNTHETIC_EXECUTION_SOURCE_UNRESOLVED')
      if (lineage.state === 'cancelled' || lineage.current?.payloadHash !== fact.payloadHash)
        continue
      if (
        fact.data.state !== 'rolled_back' &&
        fact.data.configurationKey !== binding.configurationKey
      )
        throw new PlatformError('VALIDATION_BLOCKED', 'SYNTHETIC_EXECUTION_CONFIGURATION_MISMATCH')
      const captured = await tx.facts.getFact(settings.settings, binding.sourceId, {
        sourceRecordKey: fact.sourceRecordKey,
        sourceRevision: fact.sourceRevision,
      })
      if (!captured || captured.fact.payloadHash !== fact.payloadHash)
        throw new PlatformError('INTEGRITY_VIOLATION')
      result.push(captured)
    }
    return result.sort(
      (a, b) =>
        Date.parse(a.fact.eventTime) - Date.parse(b.fact.eventTime) || a.id.localeCompare(b.id),
    )
  }
  private execution(ids?: readonly string[]) {
    let index = 0
    return new ManageDecisionExecution({
      unitOfWork: this.deps.unitOfWork,
      hasher: this.deps.evidence.hasher,
      ids: { next: () => ids?.[index++] ?? this.deps.evidence.ids.next() },
      capabilities: this.deps.capabilities,
      decisions: this.deps.decisions,
    })
  }
  private async compare(
    c: RequestContext,
    settings: SyntheticCompanySettingsView,
    plan: DecisionExecutionView,
    captured: CapturedDecisionFact,
    observationId: string,
    coverageId: string | null,
    planRevisionId: string,
    tx: ObservationTransactionalPorts,
  ) {
    const pin = syntheticCompanySelectionOf(settings.settings),
      sources = await this.deps.comparisonSources(c, settings, plan, captured, tx)
    const economicPin = await this.deps.evidence.hasher.sha256Hex(
      canonicalJson({
        settings: settings.evidenceRevisionId,
        observationId,
        coverageId,
        planRevisionId,
        sources,
      }),
    )
    const producerEventKey = `company-comparison:${economicPin}`
    const comparisons = new ManageDecisionFollowupComparison({
      hasher: this.deps.evidence.hasher,
      ids: this.deps.evidence.ids,
      writerEnabled: this.deps.capabilities.decisions,
      unitOfWork: {
        readSnapshot: async () => {
          throw new PlatformError('INTEGRITY_VIOLATION')
        },
        writeSnapshot: async () => {
          throw new PlatformError('INTEGRITY_VIOLATION')
        },
      },
    })
    return comparisons.create(
      c,
      {
        organizationId: pin.organizationId,
        dataMode: pin.dataMode,
        caseId: pin.caseId,
        decisionRecordId: pin.decisionRecordId,
        evaluationRunId: pin.evaluationRunId,
        evaluationFingerprint: pin.evaluationFingerprint,
        executionPlanRevisionId: planRevisionId,
        executionObservationRevisionId: observationId,
        applicationCoverageRevisionId: coverageId,
        ...sources,
        parentComparisonId: null,
        producerEventKey,
        logicalCommandId: producerEventKey,
      },
      tx.followupComparisons!,
    )
  }
  async consumeInSnapshot(
    c: RequestContext,
    settings: SyntheticCompanySettingsView,
    tx: ObservationTransactionalPorts,
  ): Promise<SyncSyntheticCompanyResult> {
    const pin = syntheticCompanySelectionOf(settings.settings),
      profile = settings.settings.profile,
      scope = { organizationId: pin.organizationId, dataMode: pin.dataMode }
    if (!tx.syntheticCompanyRegistry) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    await this.settings.authorizeReplay(c, pin, tx)
    await this.requireObservationAccess(c, scope, tx)
    await tx.syntheticCompanyRegistry.lock(scope, settings.evidenceRevisionId, pin.caseId)
    await this.settings.authorizeReplay(c, pin, tx)
    const facts = await this.facts(c, settings, tx),
      receipts: SyntheticCompanyExecutionReceipt[] = []
    if (
      facts.length &&
      (!tx.workflow || !tx.workItems || !tx.followupComparisons || !tx.applicationCoverages)
    )
      throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    const planId = await this.planId(settings),
      service = this.execution()
    let plan: DecisionExecutionView | null = null
    for (const captured of facts) {
      const fact = captured.fact
      if (fact.kind !== 'execution') throw new PlatformError('INTEGRITY_VIOLATION')
      if (!plan) {
        const identity = await tx.workflow!.getById(scope, planId)
        if (identity)
          plan = await service.readInSnapshot(c, { scope, caseId: pin.caseId, planId }, tx)
        else {
          const actor = await tx.currentAccess.requireWriteAccess({
              actor: c.actor,
              organizationId: scope.organizationId,
              action: 'enterprise.write',
            }),
            member = (await tx.workItems!.assignees(scope)).users.find(
              (u) => u.userId === actor.userId,
            )
          plan = await this.execution([planId]).create(
            c,
            {
              scope,
              caseId: pin.caseId,
              decisionRecordId: pin.decisionRecordId,
              evaluationFingerprint: pin.evaluationFingerprint,
              fields: {
                ownerRole: member?.roles.includes('admin') ? 'admin' : 'editor',
                assigneeUserId: actor.userId,
                plannedStart: settings.settings.profile.commercial.period.start,
                plannedEnd: settings.settings.profile.commercial.period.end,
                targetDescription: '서버 합성 기업의 고정 구성 대상',
                successCriteria: ['고정 원천의 적용 범위와 같은 cohort 관측 확인'],
                rollbackCriteria: ['실패·롤백·원천 정정 시 후속 비교 제한'],
              },
            },
            tx,
          )
        }
      }
      const ref = {
        scope,
        caseId: pin.caseId,
        planId,
        expectedRevisionId: plan.revisionId,
        expectedGeneration: plan.generation,
      }
      if (fact.data.state === 'started') {
        const replayed = plan.fields.state !== 'planned'
        if (plan.fields.state === 'planned')
          plan = await service.transition(c, { ...ref, state: 'in_progress' }, tx)
        receipts.push({
          sourceFactId: captured.id,
          executionPlanId: planId,
          observationRevisionId: null,
          coverageId: null,
          comparisonId: null,
          outcome: null,
          replayed,
        })
        continue
      }
      if (plan.fields.state === 'planned')
        plan = await service.transition(c, { ...ref, state: 'in_progress' }, tx)
      const tag = `[synthetic-fact:${captured.id}:${fact.payloadHash}]`,
        existing = plan.observations.find((o) => o.description.endsWith(tag))
      if (existing) {
        const coverage = await tx.applicationCoverages!.coverages.findProducerEvent(
          scope,
          pin.caseId,
          `company:${settings.evidenceRevisionId}:${captured.id}`,
        )
        // 과거 실행 증거를 보존하고 새 원천 자료는 별도의 고정 비교로 소비합니다.
        const comparison =
          coverage && plan.observations.at(-1)?.id === existing.id
            ? await this.compare(
                c,
                settings,
                plan,
                captured,
                existing.id,
                coverage.id,
                coverage.executionPlanRevisionId,
                tx,
              )
            : null
        receipts.push({
          sourceFactId: captured.id,
          executionPlanId: planId,
          observationRevisionId: existing.id,
          coverageId: coverage?.id ?? null,
          comparisonId: comparison?.id ?? null,
          outcome: existing.outcome,
          replayed: true,
        })
        continue
      }
      const previous = fact.supersedes
        ? await tx.facts!.getFact(scope, fact.sourceId, fact.supersedes)
        : null
      const correction = previous
        ? (plan.observations.find((o) =>
            o.description.endsWith(`[synthetic-fact:${previous.id}:${previous.fact.payloadHash}]`),
          )?.id ?? null)
        : null
      const outcome =
        fact.data.state === 'applied'
          ? Decimal.parse(fact.data.coverage).compare(Decimal.ONE) === 0
            ? 'applied'
            : 'partial'
          : fact.data.state
      plan = await service.recordObservation(
        c,
        {
          scope,
          caseId: pin.caseId,
          planId,
          expectedRevisionId: plan.revisionId,
          expectedGeneration: plan.generation,
          observation: {
            occurredAt:
              fact.data.state === 'applied'
                ? (fact.data.appliedAt ?? fact.eventTime)
                : fact.eventTime,
            outcome,
            description: `저장된 합성 실행 원천의 ${outcome} 증거입니다. ${tag}`,
            correctsObservationRevisionId: correction,
          },
        },
        tx,
      )
      const observation = plan.observations.at(-1)!
      const nextState =
        outcome === 'applied'
          ? 'applied'
          : outcome === 'failed'
            ? 'failed'
            : outcome === 'rolled_back' &&
                ['applied', 'observing', 'completed', 'failed'].includes(plan.fields.state)
              ? 'rolled_back'
              : null
      if (nextState && nextState !== plan.fields.state)
        plan = await service.transition(
          c,
          {
            scope,
            caseId: pin.caseId,
            planId,
            expectedRevisionId: plan.revisionId,
            expectedGeneration: plan.generation,
            state: nextState,
          },
          tx,
        )
      let coverageId: string | null = null
      const producerEventKey = `company:${settings.evidenceRevisionId}:${captured.id}`
      if (fact.data.state === 'applied' && fact.data.appliedAt !== null) {
        const entry: DecisionApplicationCoverageFeedEntry = {
          ...scope,
          serviceId: profile.serviceId,
          caseId: pin.caseId,
          decisionRecordId: pin.decisionRecordId,
          executionPlanRevisionId: plan.revisionId,
          executionObservationRevisionId: observation.id,
          populationId: profile.coverage.populationId,
          cohortId: profile.coverage.cohortId,
          actualAppliedAt: fact.data.appliedAt,
          appliedCount: Decimal.parse(profile.coverage.targetCount)
            .times(Decimal.parse(fact.data.coverage))
            .toString(),
          targetCount: profile.coverage.targetCount,
          countUnit: profile.coverage.unit,
          sourceFactRevisionId: captured.id,
          sourceFactPayloadHash: fact.payloadHash,
          sourceId: fact.sourceId,
          sourceRecordKey: fact.sourceRecordKey,
          sourceRevision: fact.sourceRevision,
          rightsSourceRevisionId: settings.sourceRevisionId,
          producerEventKey,
          syntheticDependency: true,
        }
        const parent = tx.applicationCoverages!,
          coverageService = new RecordDecisionApplicationCoverage({
            hasher: this.deps.evidence.hasher,
            ids: this.deps.evidence.ids,
            writerEnabled: this.deps.capabilities.decisions,
            unitOfWork: {
              readSnapshot: async () => {
                throw new PlatformError('INTEGRITY_VIOLATION')
              },
              writeSnapshot: async () => {
                throw new PlatformError('INTEGRITY_VIOLATION')
              },
            },
          })
        const coverage = await coverageService.execute(
          c,
          { scope, caseId: pin.caseId, feedId: producerEventKey },
          {
            ...parent,
            sources: {
              readFeed: async () => entry,
              requireCurrentSource: (...args) => parent.sources.requireCurrentSource(...args),
            },
          },
        )
        coverageId = coverage.id
      }
      const comparison = await this.compare(
        c,
        settings,
        plan,
        captured,
        observation.id,
        coverageId,
        plan.revisionId,
        tx,
      )
      receipts.push({
        sourceFactId: captured.id,
        executionPlanId: planId,
        observationRevisionId: observation.id,
        coverageId,
        comparisonId: comparison.id,
        outcome,
        replayed: false,
      })
    }
    return {
      sourceRefresh: 'received_facts_only',
      collectedAt:
        profile.feedBinding && tx.facts
          ? ((await tx.facts.getCheckpoint(scope, profile.feedBinding.sourceId))?.updatedAt ?? null)
          : null,
      status: receipts.some((r) => r.observationRevisionId !== null)
        ? 'synchronized'
        : 'prepared_waiting_for_observation',
      settings,
      acceptedFactIds: receipts.map((r) => r.sourceFactId),
      executions: receipts,
      syntheticDependency: true,
    }
  }
  async sync(
    c: RequestContext,
    input: SyncSyntheticCompanyInput,
    transaction?: ObservationTransactionalPorts,
  ) {
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'decisions')
    const work = async (tx: ObservationTransactionalPorts) => {
      await tx.currentAccess.requireWriteAccess({
        actor: c.actor,
        organizationId: input.organizationId,
        action: 'enterprise.write',
      })
      if (!tx.syntheticCompanyRegistry) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      await tx.syntheticCompanyRegistry.lock(input, SYNTHETIC_COMPANY_PIPELINE_SLOT)
      await this.requireObservationAccess(c, input, tx)
      const stored =
        (await this.settings.readInSnapshot(c, input, tx, true)) ??
        (await this.settings.prepare(c, input, tx))
      const sourceRefresh =
        (await this.deps.refreshSource?.(c, stored, tx)) ?? 'received_facts_only'
      const result = await this.consumeInSnapshot(c, stored, tx)
      await this.deps.evaluateArrival?.(c, input, tx)
      return { ...result, sourceRefresh }
    }
    return transaction ? work(transaction) : this.deps.unitOfWork.writeSnapshot(work)
  }
  async sourceArrivals(
    c: RequestContext,
    scope: EnterpriseScope,
    tx: ObservationTransactionalPorts,
  ) {
    const cases = await tx.cases.list(scope, { limit: 65 })
    if (cases.length === 65) throw new PlatformError('VALIDATION_BLOCKED')
    for (const identity of [...cases].sort((a, b) => a.id.localeCompare(b.id))) {
      const selected = await tx.evaluations.getCurrentDecisionRecord(scope, identity.id)
      if (
        !selected ||
        selected.selectionType !== 'select' ||
        !selected.selectedAlternativeRevisionId ||
        identity.currentRevisionId !== selected.caseRevisionId ||
        identity.archivedAt !== null
      )
        continue
      const evaluation = await tx.evaluations.getWorkflowById(scope, selected.evaluationRunId)
      if (!evaluation) continue
      const input: SyncSyntheticCompanyInput = {
        ...scope,
        caseId: identity.id,
        decisionRecordId: selected.id,
        evaluationRunId: selected.evaluationRunId,
        evaluationFingerprint: evaluation.document.fingerprint,
        alternativeRevisionId: selected.selectedAlternativeRevisionId,
        profileKey: 'company/customer-support/1',
      }
      if (!(await this.settings.hasStored(input, tx))) {
        await this.deps.evaluateArrival?.(c, input, tx)
        continue
      }
      const stored = await this.settings.readInSnapshot(c, input, tx, true)
      if (stored) await this.consumeInSnapshot(c, stored, tx)
      await this.deps.evaluateArrival?.(c, input, tx)
    }
  }
}
