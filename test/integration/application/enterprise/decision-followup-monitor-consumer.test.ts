import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { ManageDecisionFollowupComparison } from '@/application/enterprise/use-cases/manage-decision-followup-comparison'
import { ConsumeDecisionMonitorSamples } from '@/application/enterprise/use-cases/consume-decision-monitor-samples'
import { createDecisionFollowupMonitorConsumer } from '@/infrastructure/enterprise/decision-followup-monitor-consumer'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import type {
  CreateDecisionFollowupComparison,
  DecisionFollowupComparisonDocument,
  DecisionFollowupHydratedInputs,
} from '@/application/enterprise/dtos/decision-followup-comparison'
import type {
  DecisionFollowupWritePorts,
  DecisionFollowupUnitOfWork,
} from '@/application/enterprise/ports/decision-followup-comparisons'
import type {
  DecisionMonitorSpecification,
  DecisionMonitorCapture,
  DecisionMonitorSavedState,
} from '@/application/enterprise/dtos/decision-monitor-samples'
import type { DecisionMonitorSampleTransaction } from '@/application/enterprise/ports/decision-monitor-samples'
import type { RequestContext } from '@/application/platform/request-context'
import { decisionFollowupFixture, followupId } from '../../../support/decision-followup-fixture'
function fixture() {
  const f = decisionFollowupFixture(),
    docs = new Map<string, DecisionFollowupComparisonDocument>(),
    audits: string[] = [],
    captures: DecisionMonitorCapture[] = [],
    seen = new Set<string>()
  let state: DecisionMonitorSavedState | null = null,
    failAppend = false,
    sourceRestriction: readonly string[] = [],
    sourceDenied = false
  const context: RequestContext & { actor: Extract<RequestContext['actor'], { kind: 'user' }> } = {
    actor: {
      kind: 'user',
      userId: followupId(1),
      verifiedEmail: null,
      memberships: [],
      platformRoles: [],
    },
    requestId: 'followup-consumer',
    now: new Date('2026-11-02T00:00:00Z'),
  }
  const selection: CreateDecisionFollowupComparison = {
    ...f.scope,
    caseId: followupId(2),
    decisionRecordId: f.execution.observation.decisionRecordId,
    evaluationRunId: f.originalPlan.evaluationRunId,
    evaluationFingerprint: f.originalPlan.fingerprint,
    executionPlanRevisionId: f.execution.planRevisionId,
    executionObservationRevisionId: f.execution.observation.id,
    applicationCoverageRevisionId: f.execution.coverage.sourceRevisionId,
    adjustedPlanLedgerRevisionId: followupId(41),
    actualCostLedgerRevisionId: followupId(42),
    adjustedOutcomeDatasetRevisionId: f.adjustedOutcome.dataset.id,
    actualOutcomeDatasetRevisionId: f.actualOutcome.dataset.id,
    adjustedLaborDatasetRevisionId: f.adjustedLabor.dataset.id,
    actualLaborDatasetRevisionId: f.actualLabor.dataset.id,
    parentComparisonId: null,
    producerEventKey: 'confirmed-observation-one',
    logicalCommandId: 'comparison-one',
  }
  const ids = [
    selection.evaluationRunId,
    selection.executionPlanRevisionId,
    selection.executionObservationRevisionId,
    selection.applicationCoverageRevisionId!,
    selection.adjustedPlanLedgerRevisionId!,
    selection.actualCostLedgerRevisionId!,
    selection.adjustedOutcomeDatasetRevisionId!,
    selection.actualOutcomeDatasetRevisionId!,
    selection.adjustedLaborDatasetRevisionId!,
    selection.actualLaborDatasetRevisionId!,
  ]
  const pins = ids.map((id) => ({
    id,
    payloadHash:
      id === selection.applicationCoverageRevisionId
        ? f.execution.coverage.sourceHash
        : 'd'.repeat(64),
    kind: 'fixture',
  }))
  const hydrated: DecisionFollowupHydratedInputs = {
    input: f,
    sourcePins: pins,
    metricSources: {
      cost: { pins: [pins[5]!], observedAt: f.actualCostObservedAt },
      outcome: { pins: [pins[7]!], observedAt: f.actualOutcome.dataset.cohort.observedUntil },
      labor: { pins: [pins[9]!], observedAt: f.actualLabor.dataset.cohort.observedUntil },
    },
    dataReferences: [],
  }
  const monitor: DecisionMonitorSpecification = {
    ...f.scope,
    id: followupId(80),
    serviceId: f.basis.serviceId,
    targetRevisionId: f.originalPlan.evaluationRunId,
    conditionRevisionId: followupId(81),
    conditionPayloadHash: 'c'.repeat(64),
    causeType: 'cost_change',
    condition: {
      kind: 'metric',
      metric: 'cost_delta',
      unit: 'KRW',
      period: f.basis.period,
      operator: 'lt',
      threshold: '0',
    },
    majorCondition: null,
    policy: {
      revisionId: followupId(81),
      payloadHash: 'e'.repeat(64),
      version: 'decision-work-signal/1',
      clearAfterMs: 86400000,
      reopenAfterMs: 86400000,
      maxNormalGapMs: 21600000,
    },
    cohort: {
      populationId: f.basis.populationId,
      cohortId: f.basis.cohortId,
      definitionRevisionIds: f.basis.definitionRevisionIds,
      basis: f.basis.cohortBasis,
    },
  }
  const ports: DecisionFollowupWritePorts = {
    currentAccess: {
      requireReadAccess: async () => context.actor,
      requireWriteAccess: async () => context.actor,
    },
    sources: {
      hydrate: async () => hydrated,
      requireCurrentSources: async () => {
        if (sourceDenied) throw new Error('source process denied')
        return sourceRestriction
      },
    },
    comparisons: {
      getById: async (_scope, id) => docs.get(id) ?? null,
      findCommand: async (_scope, _case, _actor, command) =>
        [...docs.values()].find((doc) => doc.selection.logicalCommandId === command) ?? null,
      list: async () => [...docs.values()],
      insert: async (doc) => {
        docs.set(doc.id, doc)
      },
    },
    audit: {
      recordComparison: async (_c, doc) => {
        audits.push(doc.id)
      },
    },
  }
  const atomic = async <T>(work: () => Promise<T>) => {
    const previousDocs = new Map(docs),
      previousAudits = audits.length,
      previousCaptures = captures.length,
      previousState = structuredClone(state),
      keys = [...seen]
    try {
      return await work()
    } catch (error) {
      docs.clear()
      previousDocs.forEach((doc, id) => docs.set(id, doc))
      audits.splice(previousAudits)
      captures.splice(previousCaptures)
      state = previousState
      seen.clear()
      keys.forEach((key) => seen.add(key))
      throw error
    }
  }
  const uow: DecisionFollowupUnitOfWork = {
    readSnapshot: async (work) => work(ports),
    writeSnapshot: async (work) => atomic(() => work(ports)),
  }
  let next = 200
  const followup = new ManageDecisionFollowupComparison({
    unitOfWork: uow,
    hasher: { sha256Hex: async (value) => createHash('sha256').update(value).digest('hex') },
    ids: { next: () => followupId(next++) },
    writerEnabled: true,
  })
  const monitorTx: Omit<DecisionMonitorSampleTransaction, 'readSample'> = {
    requireCurrentProcessing: async () => {},
    readMonitor: async () => monitor,
    readState: async () => state,
    hasEconomicSample: async (_scope, _monitor, _policy, key) => seen.has(key),
    append: async (capture) => {
      captures.push(capture)
      state = {
        revisionId: followupId(500 + captures.length),
        generation: captures.length,
        occurrence: capture.occurrence,
      }
      seen.add(capture.sample.economicSampleKey)
      if (failAppend) throw new Error('signal audit rejected')
    },
  }
  const consumer = new ConsumeDecisionMonitorSamples({
    unitOfWork: {
      writeSnapshot: async () => {
        throw new Error('nested consumer transaction')
      },
    },
    capabilities: enterpriseCapabilities({ decisions: true }),
  })
  const hook = createDecisionFollowupMonitorConsumer({
    scope: f.scope,
    consumer,
    monitorTransaction: monitorTx,
    followupReader: followup,
    followupTransaction: ports,
    selector: {
      currentForSample: async (_c, _scope, sample) =>
        sample.metric === 'cost_delta' ? [monitor.id] : [],
    },
  })
  const writePorts: DecisionFollowupWritePorts = { ...ports, sampleConsumer: hook }
  return {
    context,
    selection,
    followup,
    docs,
    audits,
    captures,
    monitor,
    writePorts,
    atomic,
    monitorTx,
    fail: () => {
      failAppend = true
    },
    restrict: () => {
      sourceRestriction = ['execution_rolled_back']
    },
    deny: () => {
      sourceDenied = true
    },
  }
}
describe('실제 comparison producer와 변화 consumer의 같은 transaction 연결', () => {
  it('B가 생성한 cost_delta와 조정 cohort를 그대로 소비하고 source pin을 보존합니다', async () => {
    const f = fixture(),
      created = await f.atomic(() => f.followup.create(f.context, f.selection, f.writePorts))
    expect(created.samples.find((sample) => sample.metric === 'cost_delta')).toMatchObject({
      status: 'calculated',
      value: '-90',
      observedAt: '2026-11-01T00:00:00.000Z',
    })
    expect(f.captures).toHaveLength(1)
    expect(f.captures[0]!.sample).toMatchObject({
      metric: 'cost_delta',
      value: '-90',
      sourceComparisonId: created.id,
      sourceComparisonHash: created.payloadHash,
      execution: { appliedCount: '60', targetCount: '100' },
    })
    expect(f.captures[0]!.occurrence).toMatchObject({
      status: 'active',
      openedAt: '2026-11-01T00:00:00.000Z',
    })
    expect(f.captures[0]!.monitor.targetRevisionId).toBe(f.selection.evaluationRunId)
  })
  it('producer command와 동일 경제 sample의 재저장은 새 통지·발생을 만들지 않습니다', async () => {
    const f = fixture()
    await f.atomic(() => f.followup.create(f.context, f.selection, f.writePorts))
    await f.atomic(() => f.followup.create(f.context, f.selection, f.writePorts))
    expect(f.docs.size).toBe(1)
    expect(f.captures).toHaveLength(1)
    await f.atomic(() =>
      f.followup.create(
        { ...f.context, now: new Date('2026-11-03T00:00:00Z') },
        { ...f.selection, logicalCommandId: 'comparison-two', producerEventKey: 'recollected' },
        f.writePorts,
      ),
    )
    expect(f.docs.size).toBe(2)
    expect(f.audits).toHaveLength(2)
    expect(f.captures).toHaveLength(1)
  })
  it('consumer 감사 실패는 comparison·audit·발생·경제 key를 함께 rollback합니다', async () => {
    const f = fixture()
    f.fail()
    await expect(
      f.atomic(() => f.followup.create(f.context, f.selection, f.writePorts)),
    ).rejects.toThrow('signal audit rejected')
    expect(f.docs.size).toBe(0)
    expect(f.audits).toHaveLength(0)
    expect(f.captures).toHaveLength(0)
  })
  it('현재 원천 처리 권리가 없어지면 comparison 저장도 함께 취소합니다', async () => {
    const f = fixture()
    f.deny()
    await expect(
      f.atomic(() => f.followup.create(f.context, f.selection, f.writePorts)),
    ).rejects.toThrow('source process denied')
    expect(f.docs.size).toBe(0)
    expect(f.audits).toHaveLength(0)
    expect(f.captures).toHaveLength(0)
  })
  it('reader가 rollback 제한을 unknown으로 바꾸면 계산값을 다시 정상 신호로 쓰지 않습니다', async () => {
    const f = fixture()
    f.restrict()
    await f.atomic(() => f.followup.create(f.context, f.selection, f.writePorts))
    expect(f.docs.size).toBe(1)
    expect(f.captures).toHaveLength(0)
  })
})
