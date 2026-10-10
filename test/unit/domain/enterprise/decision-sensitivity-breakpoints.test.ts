import { describe, expect, it } from 'vitest'
import { Decimal } from '@/domain/value-objects/decimal'
import { evaluateOperatingSensitivity } from '@/domain/enterprise/sensitivity'
import { evaluateInvestmentCashFlow } from '@/domain/enterprise/investment-cash-flow'
import { evaluateDecisionEstimation } from '@/application/enterprise/use-cases/evaluate-decision-estimation'
import {
  DecisionDemandScenarioEvaluator,
  evaluateDecisionSensitivity,
} from '@/application/enterprise/use-cases/evaluate-decision-sensitivity'
import {
  sensitivityAlternative,
  sensitivityModel,
  sensitivityPolicy,
  sensitivityHasher,
} from '../../../support/decision-sensitivity'
import { uid } from './decision-fixtures'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH } from '@/application/enterprise/decision-analysis-engine-artifact'

describe('같은 경제 계산기의 수요 구간과 비용 교차', () => {
  it('임의 세 지점과 증설 oracle를 실제 추정 포트의 직접 계산과 일치시킵니다', async () => {
    const model = sensitivityModel(),
      policy = sensitivityPolicy()
    const evaluator = new DecisionDemandScenarioEvaluator(model, sensitivityHasher)
    const result = await evaluateDecisionEstimation(policy, evaluator, sensitivityHasher)
    const configured = ['low', 'base', 'high'].map((id) =>
      result.result.scenarios.find((v) => v.id === id)!,
    )
    expect(
      configured.map((v) =>
        v.alternatives.map((a) => (a.cost?.status === 'calculated' ? a.cost.value.amount : null)),
      ),
    ).toEqual([
      ['305400000', '340400000'],
      ['431400000', '376400000'],
      ['431402520', '452400720'],
    ])
    for (const [index, q] of ['100000', '150000', '150001'].entries()) {
      const segment = model.segments[index === 2 ? 1 : 0]!
      const alternatives = segment.alternatives.map((a) => ({
        ...a.operating!,
        additionalCost: evaluateInvestmentCashFlow(a.fixedCash!).cashTotal.times(
          Decimal.fromInteger(-1),
        ),
      }))
      const direct = evaluateOperatingSensitivity(
        model,
        alternatives,
        [
          {
            ...model.template,
            id: 'direct',
            demand: {
              ...model.template.demand,
              value: Decimal.parse(q).times(Decimal.parse(model.demandMultiplier)).toString(),
            },
          },
        ],
        policy.baselineAlternativeId,
      )
      expect(direct.scenarios[0]!.alternatives.map((a) => a.cost.amount.toString())).toEqual(
        configured[index]!.alternatives.map((a) =>
          a.cost?.status === 'calculated' ? a.cost.value.amount : null,
        ),
      )
    }
    expect(result.result.selectionRecommended).toBe(false)
    expect(result.inputManifest.evaluationEngineVersion).toBe('decision-demand-sensitivity/1')
  })
  it('첫 교차·증설 역전·두 번째 교차를 나누고 표시 반올림을 계산에 재사용하지 않습니다', async () => {
    const model = sensitivityModel(),
      evaluator = new DecisionDemandScenarioEvaluator(model, sensitivityHasher)
    const document = await evaluateDecisionSensitivity(
      sensitivityPolicy(),
      evaluator,
      { points: ['100000', '150000', '150001', '200000'], searchResolution: '0.000001' },
      sensitivityHasher,
    )
    expect(document.result.pairs[0]!.status).toBe('multiple_crossings')
    const crossings = document.result.pairs[0]!.events.filter((v) => v.kind === 'crossing')
    expect(crossings).toHaveLength(2)
    const first = Decimal.parse('215000000').dividedBy(Decimal.parse('1800'))
    const second = Decimal.parse('291000000').dividedBy(Decimal.parse('1800'))
    for (const [index, root] of [first, second].entries()) {
      expect(Decimal.parse(crossings[index]!.lower).compare(root)).toBeLessThanOrEqual(0)
      expect(Decimal.parse(crossings[index]!.upper).compare(root)).toBeGreaterThanOrEqual(0)
    }
    expect(crossings[0]!.displayValue).toBe('119444.44')
    expect(crossings[0]!.value).not.toBe(crossings[0]!.displayValue)
    expect(
      document.result.pairs[0]!.events.find((v) => v.kind === 'discontinuous_switch'),
    ).toMatchObject({ value: '150000', leftDifference: '-55000000', rightDifference: '21000000' })
    expect(document.result.selectionRecommended).toBe(false)
    expect(document.result.breakpoints[0]!.alternatives).toEqual([
      { id: 'baseline', continuity: 'continuous' },
      { id: 'candidate', continuity: 'discontinuous' },
    ])
    expect(document.inputManifest.breakpointPolicy.segments).toHaveLength(2)
    expect(document.result.points.every((v) => /^[a-f0-9]{64}$/.test(v.inputManifestHash))).toBe(
      true,
    )
    expect(document.fingerprint).toMatch(/^[a-f0-9]{64}$/)
    expect(document.engineArtifactHash).toBe(DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH)
    expect(document.inputManifest.sourceManifest.engineArtifactHash).toBe(
      document.engineArtifactHash,
    )
    expect(
      document.result.points.every(
        (v) => v.inputManifest.engineArtifactHash === document.engineArtifactHash,
      ),
    ).toBe(true)
  })
  it('교차 없음과 연속 경계의 접점을 구분합니다', async () => {
    const model = sensitivityModel(),
      api = sensitivityAlternative('baseline', '1', '100', '0')
    const contact = {
      ...model,
      demandMultiplier: '1',
      segments: [
        {
          id: 'left',
          min: '0',
          max: '100',
          includeMin: true,
          includeMax: true,
          alternatives: [api, sensitivityAlternative('candidate', '0', '200', '0')],
        },
        {
          id: 'right',
          min: '100',
          max: '220000',
          includeMin: false,
          includeMax: true,
          alternatives: [api, sensitivityAlternative('candidate', '2', '0', '0')],
        },
      ],
    }
    const touch = await evaluateDecisionSensitivity(
      sensitivityPolicy(),
      new DecisionDemandScenarioEvaluator(contact, sensitivityHasher),
      { points: [], searchResolution: '0.000001' },
      sensitivityHasher,
    )
    expect(touch.result.pairs[0]!.status).toBe('contact')
    expect(touch.result.pairs[0]!.events).toEqual([
      expect.objectContaining({ kind: 'contact', value: '100' }),
    ])
    const none = {
      ...contact,
      segments: [
        {
          ...contact.segments[0]!,
          max: '220000',
          alternatives: [api, sensitivityAlternative('candidate', '1', '200', '0')],
        },
      ],
    }
    const result = await evaluateDecisionSensitivity(
      sensitivityPolicy(),
      new DecisionDemandScenarioEvaluator(none, sensitivityHasher),
      { points: ['100'], searchResolution: '0.000001' },
      sensitivityHasher,
    )
    expect(result.result.pairs[0]!.status).toBe('none')
    expect(result.result.pairs[0]!.events).toHaveLength(0)
  })
  it('비용 입력 누락은 미산정으로 남기고 지점·대안 한도를 거부합니다', async () => {
    const model = sensitivityModel()
    const missing = {
      ...model,
      segments: model.segments.map((s) => ({
        ...s,
        alternatives: s.alternatives.map((a) =>
          a.id === 'candidate' ? { ...a, fixedCash: null } : a,
        ),
      })),
    }
    const result = await evaluateDecisionSensitivity(
      sensitivityPolicy(),
      new DecisionDemandScenarioEvaluator(missing, sensitivityHasher),
      { points: ['150001'], searchResolution: '0.000001' },
      sensitivityHasher,
    )
    expect(result.result.pairs[0]!.status).toBe('undetermined')
    expect(
      result.result.points.some((v) =>
        v.alternatives.some((a) => a.id === 'candidate' && a.cost.status === 'unknown'),
      ),
    ).toBe(true)
    await expect(
      evaluateDecisionSensitivity(
        sensitivityPolicy(),
        new DecisionDemandScenarioEvaluator(model, sensitivityHasher),
        { points: Array.from({ length: 1025 }, (_, i) => String(i)), searchResolution: '0.000001' },
        sensitivityHasher,
      ),
    ).rejects.toThrow()
    await expect(
      evaluateDecisionSensitivity(
        sensitivityPolicy(),
        new DecisionDemandScenarioEvaluator(model, sensitivityHasher),
        { points: [], searchResolution: '0.000001', maxEvaluations: 4 },
        sensitivityHasher,
      ),
    ).rejects.toThrow()
    await expect(
      evaluateDecisionSensitivity(
        sensitivityPolicy(),
        new DecisionDemandScenarioEvaluator(model, sensitivityHasher),
        { points: [], searchResolution: '0' },
        sensitivityHasher,
      ),
    ).rejects.toThrow()
    expect(
      () =>
        new DecisionDemandScenarioEvaluator(
          {
            ...model,
            segments: model.segments.map((s) => ({
              ...s,
              alternatives: Array.from({ length: 17 }, (_, i) => ({
                ...s.alternatives[0]!,
                id: `alternative-${i}`,
                operating: { ...s.alternatives[0]!.operating!, id: `alternative-${i}` },
              })),
            })),
          },
          sensitivityHasher,
        ),
    ).toThrow()
  })
  it('용량의 정확한 경계는 계산하고 초과 구간은 미산정으로 나눕니다', async () => {
    const model = sensitivityModel()
    const constrained = {
      ...model,
      segments: model.segments.map((s, index) => ({
        ...s,
        alternatives: s.alternatives.map((a) => {
          if (a.id !== 'candidate') return a
          const metadata = {
            organizationId: model.organizationId,
            dataMode: model.dataMode,
            id: uid(300 + index),
            entityId: uid(310 + index),
            revisionNo: 1,
            parentRevisionId: null,
            schemaVersion: 1,
            payloadHash: 'c'.repeat(64),
            createdAt: '2026-01-01T00:00:00Z',
            createdBy: uid(320),
          }
          const pool = {
            ...metadata,
            name: '합성 GPU 처리 용량',
            lifecycle: 'available' as const,
            kind: 'gpu' as const,
            period: model.template.demand.period,
            unit: model.template.demand.unit,
            populationId: model.template.demand.populationId,
            currency: 'KRW',
            capacity: { ...model.template.demand, value: index === 0 ? '5400000' : '6480000' },
            costLines: [],
          }
          return {
            ...a,
            capacity: {
              pool,
              usage: {
                ...metadata,
                id: uid(330 + index),
                entityId: uid(340 + index),
                poolRevisionId: pool.id,
                serviceRevisionId: uid(350),
                sourceUsageId: uid(360),
                kind: 'demand' as const,
              },
            },
          }
        }),
      })),
    }
    const result = await evaluateDecisionSensitivity(
      sensitivityPolicy(),
      new DecisionDemandScenarioEvaluator(constrained, sensitivityHasher),
      { points: ['180000', '180001', '220001'], searchResolution: '0.000001' },
      sensitivityHasher,
    )
    const at = result.result.points.find((v) => v.kind === 'scenario' && v.value === '180000')!
    expect(at.alternatives[1]!.cost.status).toBe('calculated')
    const over = result.result.points.find((v) => v.kind === 'scenario' && v.value === '180001')!
    expect(over.alternatives[1]!.cost).toMatchObject({
      status: 'unknown',
      reasonCode: 'CAPACITY_EXCEEDED',
    })
    expect(over.alternatives[1]!.capacity).toBe('violated')
    expect(result.result.feasibleSegments.find((v) => v.min === '180000')!.interpolation).toBe(
      'unavailable',
    )
    expect(
      result.result.points
        .find((v) => v.value === '220001')!
        .alternatives.every((a) => a.cost.status === 'unknown'),
    ).toBe(true)
    expect(result.result.pairs[0]!.status).toBe('undetermined')
    expect(result.result.pairs[0]!.events.filter((v) => v.kind === 'crossing')).toHaveLength(2)
  })
  it('끝점의 실제 동률과 일치 구간을 임의 단일 교차로 바꾸지 않습니다', async () => {
    const original = sensitivityModel(),
      baseline = sensitivityAlternative('baseline', '1', '0', '0')
    const endpoint = {
      ...original,
      demandMultiplier: '1',
      segments: [
        {
          ...original.segments[0]!,
          max: '220000',
          alternatives: [baseline, sensitivityAlternative('candidate', '2', '0', '0')],
        },
      ],
    }
    const contact = await evaluateDecisionSensitivity(
      sensitivityPolicy(),
      new DecisionDemandScenarioEvaluator(endpoint, sensitivityHasher),
      { points: [], searchResolution: '0.000001' },
      sensitivityHasher,
    )
    expect(contact.result.pairs[0]!.status).toBe('contact')
    expect(contact.result.pairs[0]!.events).toEqual([
      expect.objectContaining({ kind: 'contact', value: '0' }),
    ])
    const coincident = {
      ...endpoint,
      segments: [
        {
          ...endpoint.segments[0]!,
          alternatives: [baseline, sensitivityAlternative('candidate', '1', '0', '0')],
        },
      ],
    }
    const same = await evaluateDecisionSensitivity(
      sensitivityPolicy(),
      new DecisionDemandScenarioEvaluator(coincident, sensitivityHasher),
      { points: [], searchResolution: '0.000001' },
      sensitivityHasher,
    )
    expect(same.result.pairs[0]!.status).toBe('coincident')
    expect(same.result.pairs[0]!.events).toEqual([
      expect.objectContaining({ kind: 'coincident_interval', lower: '0', upper: '220000' }),
    ])
  })
  it('원천·지점·최종 지문을 재현하고 원래 모델의 이후 변경과 제한된 근거를 차단합니다', async () => {
    const model = sensitivityModel(),
      evaluator = new DecisionDemandScenarioEvaluator(model, sensitivityHasher),
      policy = sensitivityPolicy()
    const options = { points: ['150001'], searchResolution: '0.000001' }
    const first = await evaluateDecisionSensitivity(policy, evaluator, options, sensitivityHasher)
    expect(first.inputManifestHash).toBe(
      await sensitivityHasher.sha256Hex(canonicalJson(first.inputManifest)),
    )
    expect(first.resultHash).toBe(await sensitivityHasher.sha256Hex(canonicalJson(first.result)))
    expect(first.fingerprint).toBe(
      await sensitivityHasher.sha256Hex(
        canonicalJson({
          engineVersion: first.engineVersion,
          inputManifestHash: first.inputManifestHash,
          resultHash: first.resultHash,
        }),
      ),
    )
    for (const point of first.result.points)
      expect(point.inputManifestHash).toBe(
        await sensitivityHasher.sha256Hex(canonicalJson(point.inputManifest)),
      )
    Object.assign(model.segments[0]!.alternatives[0]!.operating!.assumptions, {
      inputTokensPerCall: '2000000',
    })
    const changed = {
      ...model,
      segments: model.segments.map((s) => ({
        ...s,
        alternatives: s.alternatives.map((a) =>
          a.id === 'candidate' ? { ...a, fixedCash: null } : a,
        ),
      })),
    }
    const second = await evaluateDecisionSensitivity(
      policy,
      new DecisionDemandScenarioEvaluator(changed, sensitivityHasher),
      options,
      sensitivityHasher,
    )
    expect(second.inputManifest.sourceManifestHash).not.toBe(first.inputManifest.sourceManifestHash)
    expect(
      (await evaluateDecisionSensitivity(policy, evaluator, options, sensitivityHasher))
        .fingerprint,
    ).toBe(first.fingerprint)
    await expect(
      evaluateDecisionSensitivity(
        {
          ...policy,
          checks: policy.checks.map((v) => ({ ...v, resolution: 'restricted' as const })),
        },
        evaluator,
        options,
        sensitivityHasher,
      ),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
  })
})
