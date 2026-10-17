import { describe, expect, it } from 'vitest'
import { readFile } from 'node:fs/promises'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { evaluateFixedDecisionWorkflow } from '@/application/enterprise/use-cases/evaluate-decision-workflow'
import { evaluateArchivedDecisionWorkflow } from '@/infrastructure/enterprise/archives/decision-workflow-6a1082.mjs'
import { reproduceDecisionWorkflow } from '@/infrastructure/enterprise/decision-workflow-engine-registry'
import { caseRevision, makeAlternative } from '../../domain/enterprise/decision-fixtures'
import {
  createArchivedDecisionCostGraphs,
  ArchivedDecisionDemandScenarioEvaluator,
  evaluateArchivedDecisionSensitivity,
} from '@/infrastructure/enterprise/archives/decision-analysis-042230.mjs'
import {
  reproduceDecisionCostGraphs,
  reproduceDecisionSensitivity,
} from '@/infrastructure/enterprise/decision-analysis-engine-registry'
import { evaluateArchivedDecisionMultiAxisSensitivity } from '@/infrastructure/enterprise/archives/decision-multi-axis-184699.mjs'
import { evaluateDecisionMultiAxisAtArtifact } from '@/infrastructure/enterprise/decision-multi-axis-engine-registry'
import { evaluateArchivedPortfolioReview } from '@/infrastructure/enterprise/archives/enterprise-portfolio-eb4e4c.mjs'
import { evaluatePortfolioAtArtifact } from '@/infrastructure/enterprise/portfolio-engine-registry'
import { reproduceSupplyChainAtArtifact } from '@/infrastructure/enterprise/supply-chain-engine-registry'
import { reproduceArchivedSupplyChainComparison } from '@/infrastructure/enterprise/archives/supply-chain-e77b60.mjs'
import {
  sensitivityHasher,
  sensitivityModel,
  sensitivityPolicy,
} from '../../../support/decision-sensitivity'
import { multiAxisSensitivityDocumentFixture } from '../../../support/decision-multi-axis-sensitivity'
import { portfolioFixture } from '../../domain/enterprise/portfolio-fixtures'
import type { DecisionAnalysisModel } from '@/domain/enterprise/decision-analysis-model'
import type { DecisionSupplyChainDraftInput } from '@/domain/enterprise/analysis-job'
import type { SupplyChainComparisonDto } from '@/application/enterprise/dtos/supply-chain-comparison'

describe('응답시간 추가 전 고정 평가의 재현', () => {
  it('6a1082 문서는 보관한 원문으로 같은 지문을 반환한다', async () => {
    const hasher = new NodeSha256Hasher()
    const input = {
      caseRevision,
      alternatives: [makeAlternative(6), makeAlternative(8)],
      tcaInputs: [],
    }
    const old = await evaluateArchivedDecisionWorkflow(input, hasher)
    expect(old.engineArtifactHash).toBe(
      '6a10824356da286de8c2510b692ae36fc8f939e65b8ac4c8be55a35e1e8fdf87',
    )
    expect(await reproduceDecisionWorkflow(old, input, hasher)).toEqual(old)
    const current = await evaluateFixedDecisionWorkflow(input, hasher)
    expect(current.engineArtifactHash).not.toBe(old.engineArtifactHash)
    expect(current.result.alternativeResults).toEqual(old.result.alternativeResults)
    expect(input.alternatives.every((row) => !Object.hasOwn(row, 'responseTime'))).toBe(true)
  })

  it('042230의 비용 그래프와 민감도 문서를 각 과거 코드로 재현한다', async () => {
    const model = sensitivityModel(),
      policy = sensitivityPolicy()
    const basis = {
      organizationId: model.organizationId,
      dataMode: model.dataMode,
      serviceId: model.organizationId,
      period: policy.period,
      currency: 'KRW',
      recognitionBasis: 'period_cost' as const,
      scopeKey: 'direct_api',
    }
    const pin = { kind: 'tca_evaluation' as const, id: 'run-1', payloadHash: 'a'.repeat(64) }
    const graph = await createArchivedDecisionCostGraphs(
      {
        before: basis,
        after: basis,
        periodPolicy: 'same_period',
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
      },
      sensitivityHasher,
    )
    expect(graph.engineArtifactHash).toBe(
      '042230ee10c9decd8c2e5058ff9795cdb5853322b5680696953626348fe40000',
    )
    expect(await reproduceDecisionCostGraphs(graph, sensitivityHasher)).toEqual(graph)
    const options = { points: ['100000', '150000', '150001'], searchResolution: '0.000001' }
    const sensitivity = await evaluateArchivedDecisionSensitivity(
      policy,
      new ArchivedDecisionDemandScenarioEvaluator(model, sensitivityHasher),
      options,
      sensitivityHasher,
    )
    expect(sensitivity.engineArtifactHash).toBe(graph.engineArtifactHash)
    expect(
      await reproduceDecisionSensitivity(sensitivity, model, options, sensitivityHasher),
    ).toEqual(sensitivity)
  })

  it('184699의 다중 축 문서와 지문을 과거 코드로 재현한다', async () => {
    const fixture = await multiAxisSensitivityDocumentFixture()
    const policy = fixture.inputManifest.fixedPolicy
    const model: DecisionAnalysisModel = {
      organizationId: policy.document.organizationId,
      dataMode: 'demo',
      format: 'ai-cost-dashboard/decision-analysis-model',
      version: 1,
      id: policy.document.modelId,
      createdAt: policy.adoptedAt,
      createdBy: policy.document.serviceId,
      selection: {
        scope: policy.document,
        caseId: policy.document.caseId,
        caseRevisionId: policy.document.caseRevisionId,
        evaluationRunId: policy.document.evaluationRunId,
        alternatives: [],
        fxRevisionId: null,
        temporalPolicy: 'snapshot_reference',
        demandDomain: { min: '0', max: '220000' },
        demandMultiplier: '36',
      },
      evaluationFingerprint: policy.document.evaluationFingerprint,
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
      model: fixture.inputManifest.sourceManifest.model,
      policy: fixture.inputManifest.policy,
      sourceManifestHash: policy.document.modelSourceManifestHash,
      payloadHash: 'b'.repeat(64),
    }
    const context = {
      fixedUsdFxRate: null,
      usdTokenComponents: [],
      gpuAlternativeIds: [],
      gpuCapacity: [],
    }
    const parameters = {
      axis: 'assumption_scenarios' as const,
      values: [],
      searchResolution: null,
      scenarioIds: policy.document.scenarios.map((s) => s.id),
    }
    const document = await evaluateArchivedDecisionMultiAxisSensitivity(
      model,
      policy,
      context,
      parameters,
      sensitivityHasher,
    )
    expect(document.engineArtifactHash).toBe(
      '184699cbe3c656042c3f07195c34a63c0da9575cfbe784a8b3dd0de3e1302ad5',
    )
    expect(
      await evaluateDecisionMultiAxisAtArtifact(
        document.engineArtifactHash,
        model,
        policy,
        context,
        parameters,
        sensitivityHasher,
      ),
    ).toEqual(document)
  })

  it('eb4e4c의 투자 조합 문서와 지문을 과거 코드로 재현한다', async () => {
    const input = {
      portfolio: { ...portfolioFixture([]), constraints: [] },
      alternatives: [],
      resources: [],
      usages: [],
      decisionDocuments: [],
    }
    const document = await evaluateArchivedPortfolioReview(input, sensitivityHasher)
    expect(document.engineArtifactHash).toBe(
      'eb4e4c67d68242c63dc74fbdf462048a466326b6c0e594d82d77c6f81a962fe2',
    )
    expect(await evaluatePortfolioAtArtifact(document, input, sensitivityHasher)).toEqual(document)
  })

  it('e77b60 공급망 코드가 보존 입력의 전체 결과를 재현한다', async () => {
    const fixture: { input: DecisionSupplyChainDraftInput; result: SupplyChainComparisonDto } =
      JSON.parse(await readFile('test/support/fixtures/supply-chain-6e7e61-replay.json', 'utf8'))
    // 결과 DTO에는 엔진 hash가 없으며, 원본 입력·결과·지문은 수정하지 않습니다.
    const input = {
      ...fixture.input,
      engineArtifactHash: 'e77b60e6ce52e71433f0ff8b0510b0be53c9a4e48348d20e5b265f5d808c3c79',
    }
    expect(
      await reproduceArchivedSupplyChainComparison(sensitivityHasher, input, fixture.result),
    ).toEqual(fixture.result)
    expect(await reproduceSupplyChainAtArtifact(input, fixture.result, sensitivityHasher)).toEqual(
      fixture.result,
    )
  })
})
