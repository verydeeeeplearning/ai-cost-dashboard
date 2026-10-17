import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { readRegisteredSupplyChainObservation } from '@/application/enterprise/read-registered-supply-chain-observation'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import { PlatformError } from '@/application/platform/platform-errors'
import type { ObservationReadPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import type {
  EnterpriseEvidenceSourceRevision,
  EnterpriseEvidenceCaptureRevision,
  EnterpriseEvidenceRevision,
} from '@/domain/enterprise/evidence-source'
import type { EnterpriseSourceRightsRevision } from '@/domain/enterprise/source-rights'
import type { RegisteredSupplyChainObservation } from '@/domain/enterprise/registered-supply-chain-observation'
import type { DecisionExecutionView } from '@/application/enterprise/dtos/decision-execution-plan'
import type { CapturedDecisionFact } from '@/application/enterprise/ports/decision-fact-repository'
import { supplyChainFollowupFixture } from '../../../support/supply-chain-followup-fixture'
import { decisionFollowupFixture } from '../../../support/decision-followup-fixture'
import { makeDecisionFact } from '../../../support/decision-facts'
import { uid } from '../../domain/enterprise/decision-fixtures'

const hasher = {
  sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
}
async function setup() {
  const f = await supplyChainFollowupFixture(),
    old = decisionFollowupFixture()
  // I11 upstream을 대체한 국소 reader 자료입니다. 저장·고정 전체 통합 증거로 사용하지 않습니다.
  const expected = { ...f.stored, createdAt: '2026-08-30T00:00:00Z' }
  const selection = { ...f.selection, recordedAt: '2026-08-31T00:00:00Z' }
  const scope = f.request.scope,
    evidenceContext = { scope: 'organization' as const, ...scope }
  const observation = {
    ...old.execution.observation,
    ...scope,
    id: uid(932),
    executionPlanId: uid(930),
    decisionRecordId: selection.id,
    serviceId: uid(1),
    occurredAt: '2026-09-01T00:00:00Z',
    createdAt: '2026-10-02T00:00:00Z',
    outcome: 'applied' as const,
  }
  const plan: DecisionExecutionView = {
    planId: uid(930),
    revisionId: uid(931),
    generation: 1,
    caseId: f.request.caseId,
    selection,
    target: f.legacyView.caseRevision.targets[0]!,
    fields: {
      state: 'applied',
      ownerRole: '업무 담당',
      assigneeUserId: null,
      plannedStart: observation.occurredAt,
      plannedEnd: '2026-10-01T00:00:00Z',
      targetDescription: '합성 업무 적용',
      successCriteria: [],
      rollbackCriteria: [],
      observationRevisionIds: [observation.id],
    },
    observations: [observation],
    syntheticDependency: true,
    completedMeans: 'observation_finished_not_benefit_achieved',
  }
  const invoice = makeDecisionFact({
    ...scope,
    sourceRecordKey: 'invoice',
    serviceKey: 'support',
    effectivePeriod: f.legacyView.caseRevision.period,
    kind: 'billing',
    data: {
      economicEventKey: 'invoice-1',
      usageRecordKey: null,
      amount: '5',
      currency: 'KRW',
      recognitionBasis: 'period_cost',
      chargeType: 'usage',
      estimated: false,
      paidAt: null,
    },
  })
  const packet: RegisteredSupplyChainObservation = {
    format: 'registered-supply-chain-observation',
    version: 1,
    context: {
      ...scope,
      serviceId: uid(1),
      serviceKey: 'support',
      period: f.legacyView.caseRevision.period,
      populationId: 'roots',
      cohortId: 'cohort-1',
      configurationKey: 'api/v1',
      configurationHash: 'a'.repeat(64),
      definitionKey: 'joint',
      definitionRevisionId: uid(20),
      definitionHash: 'b'.repeat(64),
      requirementRevisionId: uid(21),
      requirementHash: 'c'.repeat(64),
      unit: 'item',
    },
    decisionRecordId: selection.id,
    executionObservationRevisionId: observation.id,
    executionObservationHash: observation.payloadHash,
    applicationCoverageRevisionId: null,
    billing: { closed: true, allPaidAttemptsConfirmed: true, observedAt: '2026-10-02T00:00:00Z' },
    registeredResult: null,
    factRefs: [
      {
        sourceId: invoice.sourceId,
        sourceRecordKey: invoice.sourceRecordKey,
        sourceRevision: invoice.sourceRevision,
        payloadHash: invoice.payloadHash,
      },
    ],
    costPolicy: { adjustmentPolicy: 'separate_events', eventRelations: [] },
  }
  const metadata = (id: number) => ({
    id: uid(id),
    entityId: uid(id + 100),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: '2026-10-03T00:00:00Z',
    createdBy: uid(101),
  })
  const bytes = new TextEncoder().encode(canonicalJson(packet))
  let source: EnterpriseEvidenceSourceRevision = {
    ...metadata(940),
    context: evidenceContext,
    sourceKind: 'synthetic_fixture',
    publisher: '등록 합성 관측',
    sourceLocation: 'document:observation/1',
    accessMethod: 'upload',
    sourceUnit: 'item',
    sourceSchemaVersion: 'registered-supply-chain-observation/1',
    catalogSourceId: null,
  }
  source = { ...source, payloadHash: await enterpriseRevisionHash(source, hasher) }
  const rights: EnterpriseSourceRightsRevision = {
    ...metadata(941),
    sourceKind: source.sourceKind,
    sourceRevisionId: source.id,
    checkedAt: source.createdAt,
    evidenceLocation: source.sourceLocation,
    permissions: {
      read: 'allowed',
      store: 'allowed',
      process: 'allowed',
      internal_report: 'allowed',
      external_report: 'denied',
      redistribute: 'denied',
    },
    validFrom: null,
    validUntil: null,
    attribution: null,
    restrictions: [],
  }
  let capture: EnterpriseEvidenceCaptureRevision = {
    ...metadata(942),
    context: evidenceContext,
    sourceRevisionId: source.id,
    rightsRevisionId: rights.id,
    storage: { kind: 'native' },
    capture: {
      mode: 'stored',
      bodyStored: true,
      sourceLocation: source.sourceLocation,
      storageLocation: 'capture:observation/1',
      rawBytesHash: await hasher.sha256Hex(canonicalJson(packet)),
      byteLength: bytes.length,
      capturedAt: source.createdAt,
      mimeType: 'application/json',
      encoding: 'utf-8',
    },
  }
  capture = { ...capture, payloadHash: await enterpriseRevisionHash(capture, hasher) }
  let evidence: EnterpriseEvidenceRevision = {
    ...metadata(943),
    context: evidenceContext,
    sourceRevisionId: source.id,
    captureRevisionId: capture.id,
    rightsRevisionId: rights.id,
    provenance: { sourceKind: source.sourceKind, syntheticDependency: true },
    obtainedBy: 'reported',
    method: 'registered-supply-chain-observation/1',
    population: packet.context.populationId,
    measurementBoundary: 'same registered cohort',
    originalUnit: 'item',
    completeness: 'complete',
    missingScope: null,
    referenceRevisionId: null,
  }
  evidence = { ...evidence, payloadHash: await enterpriseRevisionHash(evidence, hasher) }
  const tx = {
    currentAccess: { requireReadAccess: vi.fn(async () => ({ userId: uid(101) })) },
    evidence: {
      getEvidence: vi.fn(async () => evidence),
      getSourceRevision: vi.fn(async () => source),
      getSourceControl: vi.fn(async () => ({ state: 'available' })),
      requireCurrentRights: vi.fn(async () => rights),
      getCapture: vi.fn(async () => capture),
      readCaptureBytes: vi.fn(async () => bytes),
    },
    facts: {
      getFact: vi.fn(async (): Promise<CapturedDecisionFact | null> => ({
        id: uid(944),
        fact: invoice,
        ingestedAt: invoice.observedAt,
        parentPresent: null,
      })),
      readLineage: vi.fn(async () => ({ state: 'current', current: invoice })),
    },
  }
  const context = {
    actor: { kind: 'anonymous' as const },
    requestId: 'registered-observation-read',
    now: new Date('2026-10-04T00:00:00Z'),
  }
  const read = (currentPlan: DecisionExecutionView = plan) =>
    readRegisteredSupplyChainObservation(context, tx as unknown as ObservationReadPorts, hasher, {
      expected,
      selection,
      plans: [currentPlan],
      evidenceRevisionId: evidence.id,
    })
  return { tx, read, capture, evidence, source, rights, plan }
}
describe('등록 capture와 고정 실제 관측의 읽기', () => {
  it('trace 없이 실제 capture bytes·invoice tuple·적용 관측을 읽고 제공 원가 5를 보존합니다', async () => {
    const f = await setup()
    const result = await f.read()
    expect(result.actualProvidedCosts).toMatchObject({
      totalCost: '5',
      attribution: 'partial',
      unitCost: null,
    })
    expect(result.billing).toEqual({
      closed: true,
      allPaidAttemptsConfirmed: true,
      observedAt: '2026-10-02T00:00:00Z',
    })
    expect(result.followup.execution.observation.outcome).toBe('applied')
    expect(f.tx.evidence.readCaptureBytes).toHaveBeenCalledOnce()
    expect(f.tx.facts.getFact).toHaveBeenCalledOnce()
  })
  it('현재권리 회수 시 원문이나 비용 값을 반환하지 않습니다', async () => {
    const f = await setup()
    f.tx.evidence.requireCurrentRights.mockRejectedValueOnce(
      new PlatformError('EVIDENCE_ACCESS_REVOKED'),
    )
    await expect(f.read()).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    expect(f.tx.evidence.readCaptureBytes).not.toHaveBeenCalled()
  })
  it('capture 원문 변조와 가정 source를 실제 청구 종료로 승격하지 않습니다', async () => {
    const f = await setup()
    f.tx.evidence.readCaptureBytes.mockResolvedValueOnce(new TextEncoder().encode('{}'))
    await expect(f.read()).rejects.toThrow()
    const assumed = await setup()
    const source: EnterpriseEvidenceSourceRevision = {
      ...assumed.source,
      sourceKind: 'user_assumption',
      payloadHash: await enterpriseRevisionHash(
        { ...assumed.source, sourceKind: 'user_assumption' },
        hasher,
      ),
    }
    const changed: EnterpriseEvidenceRevision = {
      ...assumed.evidence,
      provenance: { sourceKind: 'user_assumption', syntheticDependency: false },
    }
    assumed.tx.evidence.getSourceRevision.mockResolvedValue(source)
    assumed.tx.evidence.requireCurrentRights.mockResolvedValue({
      ...assumed.rights,
      sourceKind: 'user_assumption',
    })
    assumed.tx.evidence.getEvidence.mockResolvedValue({
      ...changed,
      payloadHash: await enterpriseRevisionHash(changed, hasher),
    })
    expect((await assumed.read()).billing).toMatchObject({
      closed: null,
      allPaidAttemptsConfirmed: null,
    })
  })
  it('누락된 유료 fact를 0으로 채우지 않고 확인 범위와 적용 근거를 분리합니다', async () => {
    const f = await setup()
    f.tx.facts.getFact.mockResolvedValueOnce(null)
    const result = await f.read()
    expect(result.actualProvidedCosts).toMatchObject({
      totalCost: null,
      knownSubtotal: null,
      valueStatus: 'unknown',
    })
    expect(result.followup.execution.observation.outcome).toBe('applied')
  })
  it('rollback 상태를 적용 시각으로 바꾸지 않고 실제 rollback 관측 시각만 사용합니다', async () => {
    const f = await setup(),
      changed = { ...f.plan, fields: { ...f.plan.fields, state: 'rolled_back' as const } }
    expect((await f.read(changed)).applicationRestrictions).toEqual(['ROLLBACK_TIME_UNCONFIRMED'])
    const rollback = {
      ...f.plan.observations[0]!,
      id: uid(945),
      outcome: 'rolled_back' as const,
      occurredAt: '2026-10-04T00:00:00Z',
      createdAt: '2026-10-04T00:00:00Z',
    }
    expect(
      (await f.read({ ...changed, observations: [...changed.observations, rollback] })).followup
        .execution.rollbackAt,
    ).toBe(rollback.occurredAt)
  })
})
