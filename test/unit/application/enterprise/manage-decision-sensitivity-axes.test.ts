import { expect, it, vi } from 'vitest'
import { ManageDecisionSensitivityAxes } from '@/application/enterprise/use-cases/manage-decision-sensitivity-axes'
import type { EnterpriseObservationUnitOfWork } from '@/application/enterprise/ports/observation-unit-of-work'
import type { DecisionAnalysisModel } from '@/domain/enterprise/decision-analysis-model'
import type { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { PlatformError } from '@/application/platform/platform-errors'
import { decisionAxisPolicyCodec } from '@/infrastructure/persistence/decision-axis-policy-schema'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { observationContext, observationScope } from '../../../support/enterprise-observations'
import {
  SYNTHETIC_DECISION_AXIS_POLICY_KEY,
  type DecisionAxisPolicyDocument,
} from '@/application/enterprise/dtos/decision-sensitivity-axes'

const id = (n: number) => `00000000-0000-4000-8000-${n.toString().padStart(12, '0')}`
const fingerprint = 'a'.repeat(64)
function setup() {
  let manifest = 'b'.repeat(64),
    reads = 0
  const c = { ...observationContext, now: new Date('2026-10-11T00:00:00.000Z') }
  const model = () =>
    ({
      id: id(8),
      evaluationFingerprint: fingerprint,
      sourceManifestHash: manifest,
      selection: {
        scope: observationScope,
        caseId: id(1),
        caseRevisionId: id(2),
        evaluationRunId: id(3),
      },
    }) as unknown as DecisionAnalysisModel
  const document = (m: DecisionAnalysisModel): DecisionAxisPolicyDocument => ({
    ...observationScope,
    caseId: id(1),
    caseRevisionId: id(2),
    evaluationRunId: id(3),
    evaluationFingerprint: fingerprint,
    modelSourceManifestHash: m.sourceManifestHash,
    format: 'ai-cost-dashboard/decision-axis-policy',
    version: 1,
    policyKey: SYNTHETIC_DECISION_AXIS_POLICY_KEY,
    serviceId: id(4),
    modelId: id(8),
    declaredAt: '2026-03-01T00:00:00.000Z',
    period: { start: '2026-09-01T00:00:00.000Z', end: '2026-10-01T00:00:00.000Z', timeZone: 'UTC' },
    currency: 'KRW',
    syntheticDependency: true,
    axes: [
      {
        axis: 'wage_multiplier',
        label: '임금 가정',
        unit: 'ratio',
        interpretation: 'scenario_range',
        reason: '고정 임금만 변경',
        low: '0.9',
        base: '1',
        high: '1.15',
        validDomain: { min: '0.9', max: '1.15' },
        allowed: true,
        reasonCode: null,
      },
      {
        axis: 'fx_rate',
        label: '환율',
        unit: 'KRW/USD',
        interpretation: 'scenario_range',
        reason: 'USD 부분',
        low: null,
        base: null,
        high: null,
        validDomain: { min: null, max: null },
        allowed: false,
        reasonCode: 'USD_PRICE_NOT_APPLICABLE',
      },
      {
        axis: 'gpu_utilization',
        label: '처리 용량 이용률',
        unit: 'ratio',
        interpretation: 'scenario_range',
        reason: '용량 확인',
        low: null,
        base: null,
        high: null,
        validDomain: { min: null, max: null },
        allowed: false,
        reasonCode: 'GPU_CAPACITY_UNCONFIRMED',
      },
      {
        axis: 'assumption_scenarios',
        label: '허용 조합',
        unit: 'declared_scenario',
        interpretation: 'scenario_range',
        reason: '선언한 조합만',
        low: null,
        base: null,
        high: null,
        validDomain: { min: null, max: null },
        allowed: true,
        reasonCode: null,
      },
    ],
    scenarios: [
      {
        id: 'company-base/1',
        label: '기준',
        demand: '100',
        wageMultiplier: '1',
        usdFxRate: null,
        gpuUtilization: null,
      },
    ],
    verificationChecks: [],
    gpuCapacity: [],
  })
  const requireFixedAccess = vi.fn(async (_c, m: DecisionAnalysisModel) => m)
  const readEvaluation = vi.fn(
    async () =>
      ({ document: { fingerprint } }) as unknown as Awaited<
        ReturnType<EnterpriseDecisions['readWorkflowEvaluationInSnapshot']>
      >,
  )
  const tx = {
    analysisModels: { getByEvaluation: async () => model() },
    evidence: { getSource: vi.fn(async () => null) },
    cases: { getById: async () => ({ currentRevisionId: id(2) }) },
    currentAccess: {
      requireReadAccess: vi.fn(async () => c.actor),
      requireWriteAccess: vi.fn(async () => c.actor),
    },
    syntheticCompanyRegistry: { lock: vi.fn(async () => {}) },
  }
  const write = vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx))
  const uow = {
    readSnapshot: async (fn: (t: typeof tx) => Promise<unknown>) => {
      reads++
      return fn(tx)
    },
    writeSnapshot: write,
  } as unknown as EnterpriseObservationUnitOfWork
  const service = new ManageDecisionSensitivityAxes({
    unitOfWork: uow,
    evidence: { hasher: new Sha256Hasher() } as never,
    hasher: new Sha256Hasher(),
    codec: decisionAxisPolicyCodec,
    profile: { derive: async (_c, m) => document(m) },
    sensitivity: { requireFixedAccess },
    decisions: { readWorkflowEvaluationInSnapshot: readEvaluation },
    requestNow: () => c.now,
  })
  const input = {
    ...observationScope,
    caseId: id(1),
    evaluationRunId: id(3),
    evaluationFingerprint: fingerprint,
  }
  return {
    service,
    c,
    input,
    tx,
    write,
    requireFixedAccess,
    readEvaluation,
    get reads() {
      return reads
    },
    changeManifest: () => {
      manifest = 'c'.repeat(64)
    },
  }
}
it('옵션 GET은 두 현재 snapshot을 확인하고 준비 쓰기 없이 서버 축을 반환합니다', async () => {
  const f = setup(),
    view = await f.service.read(f.c, f.input)
  expect(view.fixedPolicy).toBeNull()
  expect(view.axes.map((a) => a.axis)).toEqual([
    'wage_multiplier',
    'fx_rate',
    'gpu_utilization',
    'assumption_scenarios',
  ])
  expect(view.actions.enqueue).toEqual({ allowed: false, reasonCode: 'FIXED_AXIS_POLICY_REQUIRED' })
  expect(f.reads).toBe(2)
  expect(f.write).not.toHaveBeenCalled()
})
it('응답 직전 고정 모델이 바뀌면 이전 private 옵션을 반환하지 않습니다', async () => {
  const f = setup()
  f.requireFixedAccess.mockImplementation(async (_c, m) => {
    if (f.reads === 2) f.changeManifest()
    return { ...m, sourceManifestHash: f.reads === 2 ? 'c'.repeat(64) : m.sourceManifestHash }
  })
  await expect(f.service.read(f.c, f.input)).rejects.toMatchObject({ code: 'FINGERPRINT_CHANGED' })
  expect(f.write).not.toHaveBeenCalled()
})
it('다른 자료 모드는 읽기 전에 거부하고 stale 고정 pin은 E02 쓰기 전에 거부합니다', async () => {
  const f = setup()
  await expect(f.service.read(f.c, { ...f.input, dataMode: 'customer' })).rejects.toMatchObject({
    code: 'FORBIDDEN',
  })
  expect(f.readEvaluation).not.toHaveBeenCalled()
  await expect(
    f.service.prepare(f.c, {
      ...f.input,
      caseRevisionId: id(2),
      modelSourceManifestHash: 'd'.repeat(64),
    }),
  ).rejects.toMatchObject({ code: 'FINGERPRINT_CHANGED' })
  expect(f.tx.evidence.getSource).not.toHaveBeenCalled()
})
it('응답 직전 권리가 회수되면 private 옵션을 지웁니다', async () => {
  const f = setup()
  f.requireFixedAccess.mockImplementation(async (_c, m) => {
    if (f.reads === 2) throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    return m
  })
  await expect(f.service.read(f.c, f.input)).rejects.toMatchObject({
    code: 'EVIDENCE_ACCESS_REVOKED',
  })
  expect(f.write).not.toHaveBeenCalled()
})
