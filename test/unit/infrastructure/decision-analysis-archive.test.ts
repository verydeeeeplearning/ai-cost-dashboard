import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { verifyDecisionAnalysisArchive } from '../../../scripts/archive-decision-analysis-b03f-engine.mjs'
import {
  createArchivedDecisionCostGraphs,
  ArchivedDecisionDemandScenarioEvaluator,
  evaluateArchivedDecisionSensitivity,
} from '@/infrastructure/enterprise/archives/decision-analysis-b03f.mjs'
import { createDecisionCostGraphs } from '@/application/enterprise/decision-cost-graphs'
import {
  DecisionDemandScenarioEvaluator,
  evaluateDecisionSensitivity,
} from '@/application/enterprise/use-cases/evaluate-decision-sensitivity'
import {
  sensitivityModel,
  sensitivityPolicy,
  sensitivityHasher,
} from '../../support/decision-sensitivity'
import { ORG_ID } from '../../support/platform-db'
import {
  reproduceDecisionCostGraphs,
  reproduceDecisionSensitivity,
} from '@/infrastructure/enterprise/decision-analysis-engine-registry'

const frozenHash = 'b03f0e7f62405e224888fb751ea330f655775572bc863b31ed85d16296ea085c'
const input = () => {
  const basis = {
    organizationId: ORG_ID,
    dataMode: 'demo' as const,
    serviceId: ORG_ID,
    period: { start: '2026-09-01T00:00:00Z', end: '2026-10-01T00:00:00Z', timeZone: 'UTC' },
    currency: 'KRW',
    recognitionBasis: 'period_cost' as const,
    scopeKey: 'direct_api',
  }
  const pin = { kind: 'tca_evaluation' as const, id: 'run-1', payloadHash: 'a'.repeat(64) }
  return {
    before: basis,
    after: basis,
    periodPolicy: 'same_period' as const,
    openingPins: [pin],
    closingPins: [pin],
    reconciliationPolicy: null,
    syntheticDependency: true,
    trend: [],
    waterfall: {
      currency: 'KRW',
      opening: { amount: '9', complete: true },
      closing: { amount: '11', complete: true },
      groups: [],
    },
  }
}
describe('b03f analysis 원본과 독립 보관 실행', () => {
  it('48개 원문과 생성기·bridge·외부 import 없는 bundle의 고정 hash를 검사한다', async () => {
    const archive = JSON.parse(
      await readFile('src/infrastructure/enterprise/archives/decision-analysis-b03f.json', 'utf8'),
    )
    const bundle = await readFile(
      'src/infrastructure/enterprise/archives/decision-analysis-b03f.mjs',
      'utf8',
    )
    expect(verifyDecisionAnalysisArchive(archive, bundle)).toBe(48)
    expect(() => verifyDecisionAnalysisArchive(archive, bundle + ' ')).toThrow()
  })
  it('G01·G02의 기존 고정 문서와 지문을 재현한다', async () => {
    const document = await createArchivedDecisionCostGraphs(input(), sensitivityHasher)
    expect(document.result).toEqual(
      (await createDecisionCostGraphs(input(), sensitivityHasher)).result,
    )
    expect(document.engineArtifactHash).toBe(frozenHash)
    expect(document.result.waterfall.residual).toBe('2')
    expect(document.fingerprint).toBe(
      '7a6b2261c9d8439e659ed31ec73144c86d757cad132feef1148d9fe44f59cc43',
    )
    expect(await reproduceDecisionCostGraphs(document, sensitivityHasher)).toEqual(document)
    await expect(
      reproduceDecisionCostGraphs({ ...document, resultHash: '0'.repeat(64) }, sensitivityHasher),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    await expect(
      reproduceDecisionCostGraphs(
        { ...document, engineArtifactHash: '0'.repeat(64) },
        sensitivityHasher,
      ),
    ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
  })
  it('live Money를 보관 엔진으로 변환해 G05 문서를 재현한다', async () => {
    const model = sensitivityModel(),
      policy = sensitivityPolicy(),
      options = { points: ['100000', '150000', '150001'], searchResolution: '0.000001' }
    const archived = new ArchivedDecisionDemandScenarioEvaluator(model, sensitivityHasher)
    const document = await evaluateArchivedDecisionSensitivity(
      policy,
      archived,
      options,
      sensitivityHasher,
    )
    expect(document.result.pairs).toEqual(
      (
        await evaluateDecisionSensitivity(
          policy,
          new DecisionDemandScenarioEvaluator(model, sensitivityHasher),
          options,
          sensitivityHasher,
        )
      ).result.pairs,
    )
    expect(document.engineArtifactHash).toBe(frozenHash)
    expect(document.fingerprint).toBe(
      'ea2076112ffe6ee16d9e967865259650ff40952837c608bdf0bfac62815b80b6',
    )
    expect(await reproduceDecisionSensitivity(document, model, options, sensitivityHasher)).toEqual(
      document,
    )
  })
})
