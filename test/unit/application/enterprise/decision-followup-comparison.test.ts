import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { describe, expect, it, vi } from 'vitest'
import { ManageDecisionFollowupComparison } from '@/application/enterprise/use-cases/manage-decision-followup-comparison'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  CreateDecisionFollowupComparison,
  DecisionFollowupComparisonDocument,
  DecisionFollowupHydratedInputs,
} from '@/application/enterprise/dtos/decision-followup-comparison'
import type { DecisionFollowupSourceReader } from '@/application/enterprise/ports/decision-followup-comparisons'
import type {
  DecisionFollowupWritePorts,
  DecisionFollowupUnitOfWork,
} from '@/application/enterprise/ports/decision-followup-comparisons'
import { decisionFollowupFixture, followupId } from '../../../support/decision-followup-fixture'
import {
  parseDecisionFollowupComparison,
  decisionFollowupComparisonSchema,
} from '@/infrastructure/persistence/decision-followup-schema'
function setup() {
  const f = decisionFollowupFixture(),
    store = new Map<string, DecisionFollowupComparisonDocument>(),
    audits: string[] = [],
    observed: unknown[] = []
  const context = {
    actor: {
      kind: 'user' as const,
      userId: f.execution.observation.createdBy,
      verifiedEmail: null,
      memberships: [],
      platformRoles: [],
    },
    requestId: 'followup',
    now: new Date('2026-11-02T00:00:00Z'),
  }
  const selection: CreateDecisionFollowupComparison = {
    ...f.scope,
    caseId: followupId(40),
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
    producerEventKey: 'synthetic-source-event-one',
    logicalCommandId: 'command-one',
  }
  const pins = [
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
  ].map((id) => ({
    id,
    payloadHash:
      id === f.execution.coverage.sourceRevisionId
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
    dataReferences: [
      {
        kind: 'organization' as const,
        organizationId: f.scope.organizationId,
        dataKind: 'measurement' as const,
      },
    ],
  }
  const access = {
      requireReadAccess: vi.fn(async () => context.actor),
      requireWriteAccess: vi.fn(async () => context.actor),
    },
    sources = {
      hydrate: vi.fn<DecisionFollowupSourceReader['hydrate']>(async () => hydrated),
      requireCurrentSources: vi.fn<DecisionFollowupSourceReader['requireCurrentSources']>(
        async () => {},
      ),
    }
  const ports: DecisionFollowupWritePorts = {
    currentAccess: access,
    sources,
    comparisons: {
      getById: async (_scope, id) => store.get(id) ?? null,
      findCommand: async (_scope, _caseId, _actorId, key) =>
        [...store.values()].find((doc) => doc.selection.logicalCommandId === key) ?? null,
      list: async () => [...store.values()],
      insert: async (doc) => {
        store.set(doc.id, doc)
      },
    },
    audit: {
      recordComparison: async (_c, doc) => {
        audits.push(doc.id)
      },
    },
    sampleConsumer: {
      observe: async (_c, samples) => {
        observed.push(samples)
      },
    },
  }
  const uow: DecisionFollowupUnitOfWork = {
    readSnapshot: async (work) => work(ports),
    writeSnapshot: async (work) => work(ports),
  }
  let n = 200
  const now = vi.fn(() => context.now)
  const service = new ManageDecisionFollowupComparison({
    unitOfWork: uow,
    hasher: { sha256Hex: async (input) => createHash('sha256').update(input).digest('hex') },
    ids: { next: () => followupId(n++) },
    writerEnabled: true,
    requestNow: now,
  })
  return {
    f,
    context,
    selection,
    service,
    store,
    ports,
    sources,
    access,
    hydrated,
    audits,
    observed,
    now,
  }
}
describe('고정 후속 비교 저장과 실제 관측 sample', () => {
  it('보고 조회는 원천 보고 목적을 전달하고 권리 거부를 그대로 반환합니다', async () => {
    const f = setup(),
      document = await f.service.create(f.context, f.selection)
    await f.service.readInSnapshot(
      f.context,
      f.f.scope,
      { caseId: f.selection.caseId, comparisonId: document.id },
      f.ports,
      'internal_report',
    )
    expect(f.sources.requireCurrentSources).toHaveBeenLastCalledWith(
      expect.anything(),
      document,
      'internal_report',
    )
    f.sources.requireCurrentSources.mockImplementation(async (_c, _d, purpose) => {
      if (purpose === 'internal_report') throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    })
    await expect(
      f.service.readInSnapshot(
        f.context,
        f.f.scope,
        { caseId: f.selection.caseId, comparisonId: document.id },
        f.ports,
        'internal_report',
      ),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    expect(f.audits).toHaveLength(1)
  })
  it('requestNow를 생략한 직접 GET reader도 초기 시각을 계속 재사용하지 않습니다', async () => {
    const f = setup(),
      document = await f.service.create(f.context, f.selection)
    const reader = new ManageDecisionFollowupComparison({
      hasher: { sha256Hex: async (x) => createHash('sha256').update(x).digest('hex') },
      ids: { next: () => followupId(999) },
      writerEnabled: false,
      unitOfWork: {
        readSnapshot: async (work) => work(f.ports),
        writeSnapshot: async (work) => work(f.ports),
      },
    })
    f.sources.requireCurrentSources.mockImplementation(async (c) => {
      if (c.now.getTime() >= Date.parse('2001-01-01T00:00:00Z'))
        throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    })
    await expect(
      reader.read(
        { ...f.context, now: new Date('2000-01-01T00:00:00Z') },
        { scope: f.f.scope, caseId: f.selection.caseId, comparisonId: document.id },
      ),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
  })
  it('분모를 저장하지 않은 이전 비교 문서를 재계산하거나 새 분모로 채우지 않습니다', async () => {
    const f = setup(),
      document = await f.service.create(f.context, f.selection)
    if (document.result.quality.status !== 'calculated') throw new Error('품질 비교가 필요합니다.')
    const {
      denominator: _denominator,
      denominatorBasis: _basis,
      ...oldQuality
    } = document.result.quality
    const { payloadHash: _hash, ...unsigned } = document
    const { redeployment: _redeployment, ...oldResult } = unsigned.result
    const oldUnsigned = { ...unsigned, result: { ...oldResult, quality: oldQuality } }
    const old = {
      ...oldUnsigned,
      payloadHash: createHash('sha256').update(canonicalJson(oldUnsigned)).digest('hex'),
    }
    expect(parseDecisionFollowupComparison(old)).toEqual(old)
  })
  it('같은 snapshot의 긴 원천 조회가 끝난 뒤 실제 요청 시각으로 권리 만료를 다시 검사합니다', async () => {
    const f = setup(),
      document = await f.service.create(f.context, f.selection),
      expiry = new Date('2026-11-03T00:00:00Z')
    f.sources.requireCurrentSources.mockImplementation(async (c) => {
      if (c.now.getTime() >= expiry.getTime()) throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      f.now.mockReturnValue(expiry)
    })
    await expect(
      f.service.readSampleInSnapshot(
        f.context,
        f.f.scope,
        { comparisonId: document.id, metric: 'cost_delta' },
        f.ports,
      ),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
  })
  it('새 비교만 저장·감사·캡처하고 성공 재전송은 현재 권리만 다시 검사합니다', async () => {
    const f = setup(),
      first = await f.service.create(f.context, f.selection),
      replay = await f.service.create(f.context, f.selection)
    expect(replay).toEqual(first)
    expect(f.store.size).toBe(1)
    expect(f.audits).toHaveLength(1)
    expect(f.observed).toHaveLength(1)
    expect(first.result.cost).toMatchObject({ status: 'calculated', planned: '900', actual: '810' })
    decisionFollowupComparisonSchema.parse(first)
    expect(parseDecisionFollowupComparison(first)).toEqual(first)
    expect(() =>
      parseDecisionFollowupComparison({
        ...first,
        result: {
          ...first.result,
          claimEligibility: { causalEffect: true, realizedSavings: false, financeConfirmed: false },
        },
      }),
    ).toThrow()
    f.sources.requireCurrentSources.mockRejectedValue(new PlatformError('EVIDENCE_ACCESS_REVOKED'))
    await expect(f.service.create(f.context, f.selection)).rejects.toMatchObject({
      code: 'EVIDENCE_ACCESS_REVOKED',
    })
    expect(f.store.size).toBe(1)
  })
  it('같은 실제 원천을 새 비교로 저장해도 경제 sample과 실제 관측 시각이 바뀌지 않습니다', async () => {
    const f = setup(),
      first = await f.service.create(f.context, f.selection),
      second = await f.service.create(
        { ...f.context, now: new Date('2026-11-03T00:00:00Z') },
        {
          ...f.selection,
          logicalCommandId: 'command-two',
          producerEventKey: 'recollected-same-input',
        },
      )
    expect(first.id).not.toBe(second.id)
    const a = await f.service.readSample(f.context, f.f.scope, {
        comparisonId: first.id,
        metric: 'cost_delta',
      }),
      b = await f.service.readSample(f.context, f.f.scope, {
        comparisonId: second.id,
        metric: 'cost_delta',
      })
    expect(a.economicSampleKey).toBe(b.economicSampleKey)
    expect(a.observedAt).toBe('2026-11-01T00:00:00.000Z')
    expect(b.observedAt).toBe(a.observedAt)
    expect(b.generatedAt).not.toBe(a.generatedAt)
    expect(a.sourceComparisonHash).toBe(first.payloadHash)
  })
  it('관측 시각이 없거나 새 snapshot에서 권리가 회수되면 생성 시각으로 보충하지 않습니다', async () => {
    const f = setup()
    f.sources.hydrate.mockResolvedValue({
      ...f.hydrated,
      input: { ...f.f, actualCostObservedAt: null },
      metricSources: {
        ...f.hydrated.metricSources,
        cost: { ...f.hydrated.metricSources.cost, observedAt: null },
      },
    })
    const first = await f.service.create(f.context, f.selection),
      sample = await f.service.readSample(f.context, f.f.scope, {
        comparisonId: first.id,
        metric: 'cost_delta',
      })
    expect(sample).toMatchObject({
      status: 'unknown',
      value: null,
      observedAt: null,
      reasonCodes: ['OBSERVATION_TIME_UNKNOWN'],
    })
    f.now.mockReturnValue(new Date('2026-11-03T00:00:00Z'))
    f.sources.requireCurrentSources.mockImplementation(async (c) => {
      if (c.now.getTime() >= Date.parse('2026-11-03T00:00:00Z'))
        throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    })
    await expect(
      f.service.read(f.context, {
        scope: f.f.scope,
        caseId: f.selection.caseId,
        comparisonId: first.id,
      }),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    expect(f.audits).toHaveLength(1)
  })
})
