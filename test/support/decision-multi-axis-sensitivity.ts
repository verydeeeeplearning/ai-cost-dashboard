import type { DecisionAnalysisModel } from '@/domain/enterprise/decision-analysis-model'
import type { DecisionSensitivityAxis } from '@/domain/enterprise/decision-multi-axis-sensitivity'
import { evaluateDecisionMultiAxisSensitivity } from '@/application/enterprise/use-cases/evaluate-decision-multi-axis-sensitivity'
import {
  SYNTHETIC_DECISION_AXIS_POLICY_KEY,
  type DecisionAxisDescriptor,
  type FixedDecisionAxisPolicy,
} from '@/application/enterprise/dtos/decision-sensitivity-axes'
import { sensitivityHasher, sensitivityModel, sensitivityPolicy } from './decision-sensitivity'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
/** 화면·codec 시험용 실제 새 evaluator 문서이며 정상 DB 저장 증거를 대신하지 않습니다. */
export async function multiAxisSensitivityDocumentFixture(
  axis: DecisionSensitivityAxis = 'assumption_scenarios',
  scenarioIds?: readonly string[],
) {
  const model = sensitivityModel(),
    policy = sensitivityPolicy()
  const parent: DecisionAnalysisModel = {
    organizationId: model.organizationId,
    dataMode: model.dataMode,
    format: 'ai-cost-dashboard/decision-analysis-model',
    version: 1,
    id: id(8),
    createdAt: '2026-03-01T00:00:00.000Z',
    createdBy: id(9),
    selection: {
      scope: model,
      caseId: id(1),
      caseRevisionId: id(2),
      evaluationRunId: id(3),
      alternatives: [],
      fxRevisionId: null,
      temporalPolicy: 'snapshot_reference',
      demandDomain: { min: '0', max: '220000' },
      demandMultiplier: '36',
    },
    evaluationFingerprint: 'a'.repeat(64),
    sourcePins: [],
    publicConversion: {
      quotedCurrency: 'KRW',
      reportCurrency: 'KRW',
      fixedRate: '1',
      appliedTo: 'token_prices_only',
      applicationCount: 0,
      roundingPolicy: 'decimal12_half_even',
      prices: [],
    },
    publicSnapshotHash: 'b'.repeat(64),
    publicSources: [],
    modelPolicy: 'decision-analysis-model/1',
    model,
    policy,
    sourceManifestHash: 'c'.repeat(64),
    payloadHash: 'd'.repeat(64),
  }
  const axisRow = (a: DecisionSensitivityAxis): DecisionAxisDescriptor => ({
    axis: a,
    label:
      a === 'wage_multiplier'
        ? '임금 배율'
        : a === 'assumption_scenarios'
          ? '명시 가정 조합'
          : a === 'fx_rate'
            ? '환율'
            : '처리 용량 이용률',
    unit:
      a === 'assumption_scenarios' ? 'declared_scenario' : a === 'fx_rate' ? 'KRW/USD' : 'ratio',
    interpretation: 'scenario_range',
    reason: '고정 정책에 선언한 범위입니다.',
    low: a === 'wage_multiplier' ? '0.9' : null,
    base: a === 'wage_multiplier' ? '1' : null,
    high: a === 'wage_multiplier' ? '1.15' : null,
    validDomain: {
      min: a === 'wage_multiplier' ? '0.9' : null,
      max: a === 'wage_multiplier' ? '1.15' : null,
    },
    allowed: a === 'wage_multiplier' || a === 'assumption_scenarios',
    reasonCode:
      a === 'fx_rate'
        ? 'USD_PRICE_NOT_APPLICABLE'
        : a === 'gpu_utilization'
          ? 'GPU_CAPACITY_UNCONFIRMED'
          : null,
  })
  const fixedPolicy: FixedDecisionAxisPolicy = {
    evidenceRevisionId: id(10),
    payloadHash: 'e'.repeat(64),
    sourceRevisionId: id(11),
    sourceHash: 'f'.repeat(64),
    adoptedAt: '2026-03-02T00:00:00.000Z',
    document: {
      organizationId: model.organizationId,
      dataMode: model.dataMode,
      caseId: id(1),
      caseRevisionId: id(2),
      evaluationRunId: id(3),
      evaluationFingerprint: parent.evaluationFingerprint,
      modelSourceManifestHash: parent.sourceManifestHash,
      format: 'ai-cost-dashboard/decision-axis-policy',
      version: 1,
      policyKey: SYNTHETIC_DECISION_AXIS_POLICY_KEY,
      serviceId: id(4),
      modelId: parent.id,
      declaredAt: '2026-03-01T00:00:00.000Z',
      period: policy.period,
      currency: 'KRW',
      syntheticDependency: true,
      axes: (
        ['wage_multiplier', 'fx_rate', 'gpu_utilization', 'assumption_scenarios'] as const
      ).map(axisRow),
      scenarios: [
        {
          id: 'company-axes-low/1',
          label: '낮은 가정',
          demand: '100000',
          wageMultiplier: '0.9',
          usdFxRate: null,
          gpuUtilization: null,
        },
        {
          id: 'company-axes-base/1',
          label: '기준 가정',
          demand: '150000',
          wageMultiplier: '1',
          usdFxRate: null,
          gpuUtilization: null,
        },
        {
          id: 'company-axes-high/1',
          label: '높은 가정',
          demand: '150001',
          wageMultiplier: '1.15',
          usdFxRate: null,
          gpuUtilization: null,
        },
      ],
      verificationChecks: policy.checks,
      gpuCapacity: [],
    },
  }
  const safePolicy = fixedPolicy
  const parameters =
    axis === 'assumption_scenarios'
      ? {
          axis,
          values: [],
          searchResolution: null,
          scenarioIds: scenarioIds ?? safePolicy.document.scenarios.map((s) => s.id),
        }
      : { axis, values: ['0.9', '1', '1.15'], searchResolution: '0.001' }
  return evaluateDecisionMultiAxisSensitivity(
    parent,
    safePolicy,
    { fixedUsdFxRate: null, usdTokenComponents: [], gpuAlternativeIds: [], gpuCapacity: [] },
    parameters,
    sensitivityHasher,
  )
}
