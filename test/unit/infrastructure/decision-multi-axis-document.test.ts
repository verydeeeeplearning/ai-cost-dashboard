import { expect, it } from 'vitest'
import { multiAxisSensitivityDocumentFixture } from '../../support/decision-multi-axis-sensitivity'
import { decisionMultiAxisSensitivityDocumentSchema } from '@/infrastructure/persistence/decision-multi-axis-sensitivity-document-schema'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { evaluateDecisionMultiAxisSensitivity } from '@/application/enterprise/use-cases/evaluate-decision-multi-axis-sensitivity'
import type { DecisionAnalysisModel } from '@/domain/enterprise/decision-analysis-model'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { sensitivityHasher } from '../../support/decision-sensitivity'
it('새 가정 조합 문서를 실제 evaluator로 생성하고 엄격 codec을 왕복합니다', async () => {
  const doc = await multiAxisSensitivityDocumentFixture()
  const parsed = decisionMultiAxisSensitivityDocumentSchema.parse(JSON.parse(canonicalJson(doc)))
  expect(canonicalJson(parsed)).toBe(canonicalJson(doc))
  expect(parsed.result.scenarios.map((v) => v.label)).toEqual([
    '낮은 가정',
    '기준 가정',
    '높은 가정',
  ])
  expect(parsed.result.feasibleSegments).toEqual([])
  expect(parsed.inputManifest.breakpointPolicy.segments).toEqual([])
  expect(parsed.result.selectionRecommended).toBe(false)
  expect(parsed.result.points[0]!.inputManifest.values.demand).toBe('100000')
  expect(parsed.result.points[0]!.inputManifest.values.axisValue).toBe('0')
})
it('임금 숫자 축도 기존 수요 receipt와 구분되는 고정 원본 문서로 저장합니다', async () => {
  const doc = await multiAxisSensitivityDocumentFixture('wage_multiplier')
  expect(
    decisionMultiAxisSensitivityDocumentSchema.safeParse(JSON.parse(canonicalJson(doc))).success,
  ).toBe(true)
  expect(doc.result.axisLabel).toBe('임금 배율')
  expect(doc.inputManifest.parentModelSourceManifestHash).toBe('c'.repeat(64))
  const malformed = { ...doc, result: { ...doc.result, inventedRecommendation: true } }
  expect(decisionMultiAxisSensitivityDocumentSchema.safeParse(malformed).success).toBe(false)
})
it('임금 축의 기준점은 다른 고정 GPU 환율을 바꾸지 않습니다', async () => {
  const doc = await multiAxisSensitivityDocumentFixture(),
    fixedPolicy = doc.inputManifest.fixedPolicy
  const fixed: DecisionAnalysisModel = {
    organizationId: fixedPolicy.document.organizationId,
    dataMode: 'demo',
    format: 'ai-cost-dashboard/decision-analysis-model',
    version: 1,
    id: fixedPolicy.document.modelId,
    createdAt: fixedPolicy.adoptedAt,
    createdBy: fixedPolicy.document.serviceId,
    selection: {
      scope: fixedPolicy.document,
      caseId: fixedPolicy.document.caseId,
      caseRevisionId: fixedPolicy.document.caseRevisionId,
      evaluationRunId: fixedPolicy.document.evaluationRunId,
      alternatives: [],
      fxRevisionId: null,
      temporalPolicy: 'snapshot_reference',
      demandDomain: { min: '0', max: '220000' },
      demandMultiplier: '36',
    },
    evaluationFingerprint: fixedPolicy.document.evaluationFingerprint,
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
    publicSnapshotHash: 'a'.repeat(64),
    publicSources: [],
    modelPolicy: 'decision-analysis-model/1',
    model: doc.inputManifest.sourceManifest.model,
    policy: doc.inputManifest.policy,
    sourceManifestHash: fixedPolicy.document.modelSourceManifestHash,
    payloadHash: 'b'.repeat(64),
  }
  const policy = {
    ...fixedPolicy,
    document: {
      ...fixedPolicy.document,
      axes: fixedPolicy.document.axes.map((a) =>
        a.axis === 'fx_rate'
          ? {
              ...a,
              allowed: true,
              reasonCode: null,
              low: '20',
              base: '20',
              high: '20',
              validDomain: { min: '20', max: '20' },
            }
          : a.axis === 'gpu_utilization'
            ? {
                ...a,
                allowed: true,
                reasonCode: null,
                low: '0.65',
                base: '0.65',
                high: '0.65',
                validDomain: { min: '0.65', max: '0.65' },
              }
            : a,
      ),
      scenarios: fixedPolicy.document.scenarios.map((s) => ({
        ...s,
        usdFxRate: '20',
        gpuUtilization: '0.65',
      })),
    },
  }
  const result = await evaluateDecisionMultiAxisSensitivity(
    fixed,
    policy,
    {
      fixedUsdFxRate: '20',
      usdTokenComponents: [],
      gpuAlternativeIds: ['candidate'],
      gpuCapacity: [
        {
          alternativeId: 'candidate',
          period: fixed.model.template.demand.period,
          unit: 'request',
          instanceCount: '1',
          availableHours: '1000',
          throughputPerInstanceHour: '10000',
          sourcePin: { id: policy.evidenceRevisionId, payloadHash: policy.payloadHash },
          fixedCost: calculatedCost(Money.of(Decimal.parse('1000'), 'KRW')),
          usdCost: Money.of(Decimal.parse('80'), 'USD'),
          usdFixedRate: '5',
          usdComponentStatus: 'known',
          laborComponentStatus: 'not_applicable',
          costScopeCompatible: true,
          laborCost: null,
        },
      ],
    },
    { axis: 'wage_multiplier', values: ['1'], searchResolution: '0.001' },
    sensitivityHasher,
  )
  const base = result.result.points.find((p) => p.value === '1')!
  expect(base.alternatives.find((a) => a.id === 'candidate')!.cost).toEqual({
    status: 'calculated',
    value: { amount: '1000', currency: 'KRW' },
  })
  expect(base.inputManifest.values.usdFxRate).toBeNull()
  const parsed = decisionMultiAxisSensitivityDocumentSchema.parse(JSON.parse(canonicalJson(result)))
  // 저장소는 이미 도메인 금액으로 복원한 receipt도 같은 엄격 codec으로 다시 검증합니다.
  expect(canonicalJson(decisionMultiAxisSensitivityDocumentSchema.parse(parsed))).toBe(
    canonicalJson(result),
  )
})
