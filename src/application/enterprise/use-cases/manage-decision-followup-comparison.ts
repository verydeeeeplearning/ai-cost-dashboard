import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson, compareText } from '@/application/mappers/canonical-json'
import {
  assertEnterpriseScope,
  assertEnterpriseTimestamp,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import { evaluateDecisionFollowupComparison } from '@/domain/enterprise/decision-followup-comparison'
import { parseEnterpriseDecimal } from '@/domain/enterprise/context'
import type {
  CreateDecisionFollowupComparison,
  DecisionFollowupComparisonDocument,
  DecisionFollowupHydratedInputs,
} from '../dtos/decision-followup-comparison'
import type {
  DecisionFollowupSample,
  DecisionFollowupSamplePin,
} from '../dtos/decision-followup-sample'
import type {
  DecisionFollowupReadPorts,
  DecisionFollowupWritePorts,
  DecisionFollowupUnitOfWork,
} from '../ports/decision-followup-comparisons'
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
const present = <T>(value: T | null): T => {
  if (value === null) throw new PlatformError('NOT_FOUND')
  return value
}
export class ManageDecisionFollowupComparison {
  constructor(
    private readonly deps: {
      unitOfWork: DecisionFollowupUnitOfWork
      hasher: Hasher
      ids: IdGenerator
      writerEnabled: boolean
      requestNow?: () => Date
    },
  ) {}
  private validate(selection: CreateDecisionFollowupComparison) {
    assertEnterpriseScope(selection)
    for (const key of [
      'redeploymentPlanRevisionId',
      'caseId',
      'decisionRecordId',
      'evaluationRunId',
      'executionPlanRevisionId',
      'executionObservationRevisionId',
      'applicationCoverageRevisionId',
      'adjustedPlanLedgerRevisionId',
      'actualCostLedgerRevisionId',
      'adjustedOutcomeDatasetRevisionId',
      'actualOutcomeDatasetRevisionId',
      'adjustedLaborDatasetRevisionId',
      'actualLaborDatasetRevisionId',
      'parentComparisonId',
    ] as const)
      if (selection[key] !== null && selection[key] !== undefined)
        assertEnterpriseUuid(selection[key], key)
    if (
      !/^[a-f0-9]{64}$/.test(selection.evaluationFingerprint) ||
      !selection.logicalCommandId.trim() ||
      selection.logicalCommandId.length > 200 ||
      !selection.producerEventKey.trim() ||
      selection.producerEventKey.length > 200
    )
      throw new PlatformError('MALFORMED_REQUEST')
  }
  private pins(raw: readonly DecisionFollowupSamplePin[]) {
    const unique = new Map<string, DecisionFollowupSamplePin>()
    for (const pin of raw) {
      assertEnterpriseUuid(pin.id)
      if (!pin.kind.trim() || !/^[a-f0-9]{64}$/.test(pin.payloadHash))
        throw new PlatformError('INTEGRITY_VIOLATION')
      const key = `${pin.kind}:${pin.id.toLowerCase()}`,
        existing = unique.get(key)
      if (existing && existing.payloadHash !== pin.payloadHash)
        throw new PlatformError('FINGERPRINT_CHANGED')
      unique.set(key, { ...pin, id: pin.id.toLowerCase() })
    }
    return [...unique.values()].sort((a, b) =>
      compareText(`${a.kind}:${a.id}`, `${b.kind}:${b.id}`),
    )
  }
  private verifyHydrated(
    selection: CreateDecisionFollowupComparison,
    hydrated: DecisionFollowupHydratedInputs,
  ) {
    const input = hydrated.input,
      fixed = input.originalPlan,
      observation = input.execution.observation
    if (
      !same(fixed.evaluationRunId, selection.evaluationRunId) ||
      fixed.fingerprint !== selection.evaluationFingerprint ||
      !same(input.execution.planRevisionId, selection.executionPlanRevisionId) ||
      !same(observation.id, selection.executionObservationRevisionId) ||
      !same(observation.decisionRecordId, selection.decisionRecordId) ||
      input.basis.organizationId !== selection.organizationId ||
      input.basis.dataMode !== selection.dataMode
    )
      throw new PlatformError('FINGERPRINT_CHANGED')
    const pairs = [
      [selection.redeploymentPlanRevisionId ?? null, input.redeployment?.plan.id],
      [selection.applicationCoverageRevisionId, input.execution.coverage?.sourceRevisionId],
      [selection.adjustedOutcomeDatasetRevisionId, input.adjustedOutcome?.dataset.id],
      [selection.actualOutcomeDatasetRevisionId, input.actualOutcome?.dataset.id],
      [selection.adjustedLaborDatasetRevisionId, input.adjustedLabor?.dataset.id],
      [selection.actualLaborDatasetRevisionId, input.actualLabor?.dataset.id],
    ] as const
    for (const [requested, actual] of pairs)
      if (
        (requested === null) !== (actual === undefined) ||
        (requested && actual && !same(requested, actual))
      )
        throw new PlatformError('FINGERPRINT_CHANGED')
    const sourcePins = this.pins(hydrated.sourcePins)
    for (const id of [
      selection.evaluationRunId,
      selection.executionPlanRevisionId,
      selection.executionObservationRevisionId,
      ...pairs.map(([id]) => id),
      selection.adjustedPlanLedgerRevisionId,
      selection.actualCostLedgerRevisionId,
    ].filter((value): value is string => value !== null))
      if (!sourcePins.some((pin) => same(pin.id, id)))
        throw new PlatformError('INTEGRITY_VIOLATION')
    if (
      (selection.adjustedPlanLedgerRevisionId === null && input.adjustedPlanCost !== null) ||
      (selection.actualCostLedgerRevisionId === null && input.actualCosts.length > 0)
    )
      throw new PlatformError('FINGERPRINT_CHANGED')
    for (const metric of Object.values(hydrated.metricSources))
      for (const pin of this.pins(metric.pins))
        if (
          !sourcePins.some(
            (source) =>
              source.id === pin.id &&
              source.kind === pin.kind &&
              source.payloadHash === pin.payloadHash,
          )
        )
          throw new PlatformError('FINGERPRINT_CHANGED')
    if (
      hydrated.metricSources.cost.observedAt !== input.actualCostObservedAt ||
      hydrated.metricSources.outcome.observedAt !==
        (input.actualOutcome?.dataset.cohort.observedUntil ?? null) ||
      hydrated.metricSources.labor.observedAt !==
        (input.actualLabor?.dataset.cohort.observedUntil ?? null)
    )
      throw new PlatformError('FINGERPRINT_CHANGED')
    return sourcePins
  }
  private async samples(
    c: RequestContext,
    id: string,
    selection: CreateDecisionFollowupComparison,
    h: DecisionFollowupHydratedInputs,
    result: DecisionFollowupComparisonDocument['result'],
  ) {
    const outcome = result.outcome,
      labor = result.labor,
      quality = result.quality,
      cost = result.cost
    const metrics = [
      {
        metric: 'cost_delta',
        unit: result.basis.currency,
        value: cost.status === 'calculated' ? cost.delta : null,
        reason: cost.status === 'calculated' ? null : cost.reasonCode,
        source: h.metricSources.cost,
        dataset: h.input.actualOutcome?.dataset,
      },
      {
        metric:
          outcome.status === 'calculated' && outcome.measurementKind === 'completion'
            ? 'completion_count'
            : 'valid_outcomes',
        unit: outcome.status === 'calculated' ? outcome.unit : 'item',
        value: outcome.status === 'calculated' ? outcome.actual : null,
        reason: outcome.status === 'calculated' ? null : outcome.reasonCode,
        source: h.metricSources.outcome,
        dataset: h.input.actualOutcome?.dataset,
      },
      {
        metric: 'quality_ratio',
        unit: 'ratio',
        value: quality.status === 'calculated' ? quality.actual : null,
        reason: quality.status === 'calculated' ? null : quality.reasonCode,
        source: h.metricSources.outcome,
        dataset: h.input.actualOutcome?.dataset,
      },
      {
        metric: 'labor_time_delta',
        unit: labor.status === 'calculated' ? labor.unit : 'person_minute',
        value:
          labor.status === 'calculated'
            ? parseEnterpriseDecimal(labor.actual)
                .minus(parseEnterpriseDecimal(labor.baseline))
                .toString()
            : null,
        reason: labor.status === 'calculated' ? null : labor.reasonCode,
        source: h.metricSources.labor,
        dataset: h.input.actualLabor?.dataset,
      },
    ]
    const samples: Omit<DecisionFollowupSample, 'sourceComparisonHash'>[] = []
    for (const metric of metrics) {
      const observedAt = metric.source.observedAt
      if (observedAt !== null) {
        assertEnterpriseTimestamp(observedAt, 'observedAt')
        if (Date.parse(observedAt) > c.now.getTime()) throw new PlatformError('VALIDATION_FAILED')
      }
      const pins = this.pins(metric.source.pins)
      const cohort = {
        populationId: result.basis.populationId,
        cohortId: result.basis.cohortId,
        definitionRevisionIds: result.basis.definitionRevisionIds,
        basis: result.basis.cohortBasis,
        closed: metric.dataset?.cohort.closed ?? false,
        observedUntil: metric.dataset?.cohort.observedUntil ?? null,
      }
      const reasons = metric.reason
        ? [metric.reason]
        : observedAt === null
          ? ['OBSERVATION_TIME_UNKNOWN']
          : pins.length === 0
            ? ['ACTUAL_SOURCE_PINS_MISSING']
            : []
      const sampleKey = await this.deps.hasher.sha256Hex(
        canonicalJson({
          metric: metric.metric,
          organizationId: selection.organizationId,
          dataMode: selection.dataMode,
          serviceId: result.basis.serviceId,
          period: result.basis.period,
          populationId: cohort.populationId,
          cohortId: cohort.cohortId,
          cohortBasis: cohort.basis,
          actualSources: pins,
        }),
      )
      samples.push({
        organizationId: selection.organizationId,
        dataMode: selection.dataMode,
        serviceId: result.basis.serviceId,
        sourceComparisonId: id,
        economicSampleKey: sampleKey,
        producerEventKey: selection.producerEventKey,
        metric: metric.metric,
        status: reasons.length ? 'unknown' : 'calculated',
        value: reasons.length ? null : metric.value,
        unit: metric.unit,
        period: result.basis.period,
        observedAt,
        generatedAt: c.now.toISOString(),
        reasonCodes: reasons,
        cohort,
        execution: {
          planId: h.input.execution.observation.executionPlanId,
          planRevisionId: h.input.execution.planRevisionId,
          observationRevisionId: h.input.execution.observation.id,
          actualAppliedAt: h.input.execution.coverage?.actualAppliedAt ?? null,
          appliedCount: h.input.execution.coverage?.appliedCount ?? null,
          targetCount: h.input.execution.coverage?.targetCount ?? null,
        },
        syntheticDependency: result.syntheticDependency,
        sourcePins: pins,
        dataReferences: h.dataReferences,
      })
    }
    return samples
  }
  private async digest(
    document:
      Omit<DecisionFollowupComparisonDocument, 'payloadHash'> | DecisionFollowupComparisonDocument,
  ) {
    const unsigned: Record<string, unknown> = { ...document }
    delete unsigned.payloadHash
    return this.deps.hasher.sha256Hex(canonicalJson(unsigned))
  }
  async create(
    c: RequestContext,
    selection: CreateDecisionFollowupComparison,
    transaction?: DecisionFollowupWritePorts,
  ) {
    this.validate(selection)
    if (!this.deps.writerEnabled || selection.dataMode !== 'demo')
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const work = async (tx: DecisionFollowupWritePorts) => {
      const actor = await tx.currentAccess.requireWriteAccess({
        actor: c.actor,
        organizationId: selection.organizationId,
        action: 'enterprise.write',
      })
      const commandHash = await this.deps.hasher.sha256Hex(canonicalJson(selection)),
        existing = await tx.comparisons.findCommand(
          selection,
          selection.caseId,
          actor.userId,
          selection.logicalCommandId,
        )
      if (existing) {
        if (existing.commandHash !== commandHash) throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
        await this.checked(c, selection, existing, tx, 'process')
        return existing
      }
      const hydrated = await tx.sources.hydrate(c, selection, 'process'),
        sourcePins = this.verifyHydrated(selection, hydrated)
      await tx.currentAccess.requireWriteAccess({
        actor: c.actor,
        organizationId: selection.organizationId,
        action: 'enterprise.write',
        references: hydrated.dataReferences,
      })
      if (selection.parentComparisonId) {
        const parent = await this.readInSnapshot(
          c,
          selection,
          { comparisonId: selection.parentComparisonId, caseId: selection.caseId },
          tx,
        )
        if (
          parent.document.decisionRecordId !== selection.decisionRecordId ||
          parent.document.evaluationFingerprint !== selection.evaluationFingerprint
        )
          throw new PlatformError('FINGERPRINT_CHANGED')
      }
      const result = evaluateDecisionFollowupComparison(hydrated.input),
        id = this.deps.ids.next()
      const unsigned = {
        organizationId: selection.organizationId,
        dataMode: selection.dataMode,
        id,
        schemaVersion: 1 as const,
        policyVersion: 'decision-followup-comparison/1' as const,
        caseId: selection.caseId,
        caseRevisionId: result.originalPlan.caseRevisionId,
        decisionRecordId: selection.decisionRecordId,
        evaluationRunId: selection.evaluationRunId,
        evaluationFingerprint: selection.evaluationFingerprint,
        parentComparisonId: selection.parentComparisonId,
        selection,
        sourcePins,
        commandHash,
        inputManifestHash: await this.deps.hasher.sha256Hex(
          canonicalJson({
            input: hydrated.input,
            sourcePins,
            metricSources: hydrated.metricSources,
          }),
        ),
        createdAt: c.now.toISOString(),
        createdBy: actor.userId,
        syntheticDependency: result.syntheticDependency,
        result,
        samples: await this.samples(c, id, selection, hydrated, result),
      }
      const document: DecisionFollowupComparisonDocument = {
        ...unsigned,
        payloadHash: await this.digest(unsigned),
      }
      await tx.comparisons.insert(document)
      await tx.audit.recordComparison({ ...c, actor }, document)
      await tx.sampleConsumer?.observe(
        { ...c, actor },
        document.samples.map((sample) => ({
          ...sample,
          sourceComparisonHash: document.payloadHash,
        })),
      )
      return document
    }
    return transaction ? work(transaction) : this.deps.unitOfWork.writeSnapshot(work)
  }
  private async checked(
    c: RequestContext,
    scope: EnterpriseScope,
    document: DecisionFollowupComparisonDocument,
    tx: DecisionFollowupReadPorts,
    purpose: 'read' | 'process' | 'internal_report',
  ) {
    if (
      !same(document.organizationId, scope.organizationId) ||
      document.dataMode !== scope.dataMode ||
      (await this.digest(document)) !== document.payloadHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    await tx.currentAccess.requireReadAccess({
      actor: c.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read',
    })
    const restrictions = (await tx.sources.requireCurrentSources(c, document, purpose)) ?? []
    const now = this.deps.requestNow?.() ?? new Date()
    if (now.getTime() !== c.now.getTime()) {
      await tx.currentAccess.requireReadAccess({
        actor: c.actor,
        organizationId: scope.organizationId,
        action: 'enterprise.read',
      })
      return (await tx.sources.requireCurrentSources({ ...c, now }, document, purpose)) ?? []
    }
    return restrictions
  }
  async authorizeReplay(
    c: RequestContext,
    input: CreateDecisionFollowupComparison,
    tx: DecisionFollowupWritePorts,
  ) {
    this.validate(input)
    const actor = await tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: input.organizationId,
      action: 'enterprise.write',
    })
    const document = await tx.comparisons.findCommand(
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
  async readInSnapshot(
    c: RequestContext,
    scope: EnterpriseScope,
    input: { comparisonId: string; caseId?: string },
    tx: DecisionFollowupReadPorts,
    purpose: 'read' | 'process' | 'internal_report' = 'read',
  ) {
    const document = present(await tx.comparisons.getById(scope, input.comparisonId))
    if (input.caseId && !same(input.caseId, document.caseId)) throw new PlatformError('NOT_FOUND')
    const currentRestrictions = await this.checked(c, scope, document, tx, purpose)
    return { document, currentRestrictions }
  }
  async listInSnapshot(
    c: RequestContext,
    scope: EnterpriseScope,
    input: { caseId: string; decisionRecordId: string },
    tx: DecisionFollowupReadPorts,
  ) {
    const documents = await tx.comparisons.list(scope, { ...input, limit: 100 })
    if (documents.length === 100)
      throw new PlatformError('VALIDATION_REQUIRED', 'FOLLOWUP_COMPARISON_LIST_LIMIT')
    const items = []
    for (const document of documents) {
      if (
        !same(document.caseId, input.caseId) ||
        !same(document.decisionRecordId, input.decisionRecordId)
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      items.push({
        document,
        currentRestrictions: await this.checked(c, scope, document, tx, 'read'),
      })
    }
    return { items }
  }
  async read(
    c: RequestContext,
    input: { scope: EnterpriseScope; caseId: string; comparisonId: string },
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
  async readSample(
    c: RequestContext,
    scope: EnterpriseScope,
    input: { comparisonId: string; metric: string },
  ): Promise<DecisionFollowupSample> {
    const first = await this.deps.unitOfWork.readSnapshot((tx) =>
        this.readInSnapshot(c, scope, input, tx),
      ),
      second = await this.deps.unitOfWork.readSnapshot((tx) =>
        this.readInSnapshot(
          { ...c, now: this.deps.requestNow?.() ?? new Date() },
          scope,
          input,
          tx,
        ),
      )
    if (canonicalJson(first) !== canonicalJson(second)) throw new PlatformError('STALE_REVISION')
    const sample = present(
      second.document.samples.find((value) => value.metric === input.metric) ?? null,
    )
    return {
      ...sample,
      sourceComparisonHash: second.document.payloadHash,
      ...(second.currentRestrictions.length
        ? {
            status: 'unknown' as const,
            value: null,
            reasonCodes: [...sample.reasonCodes, ...second.currentRestrictions],
          }
        : {}),
    }
  }
  async readSampleInSnapshot(
    c: RequestContext,
    scope: EnterpriseScope,
    input: { comparisonId: string; metric: string },
    tx: DecisionFollowupReadPorts,
    purpose: 'read' | 'process' | 'internal_report' = 'read',
  ): Promise<DecisionFollowupSample> {
    const document = present(await tx.comparisons.getById(scope, input.comparisonId))
    const currentRestrictions = await this.checked(c, scope, document, tx, purpose)
    const sample = present(document.samples.find((value) => value.metric === input.metric) ?? null)
    return {
      ...sample,
      sourceComparisonHash: document.payloadHash,
      ...(currentRestrictions.length
        ? {
            status: 'unknown' as const,
            value: null,
            reasonCodes: [...sample.reasonCodes, ...currentRestrictions],
          }
        : {}),
    }
  }
}
