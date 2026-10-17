import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, expect, it, vi } from 'vitest'
import {
  formatPinArchiveProfiles,
  verifyFormatPinArchive,
} from '../../../../scripts/archive-token-supply-chain-format-pins.mjs'
import * as supplyDraft from '@/application/enterprise/supply-chain-draft'
import * as graphs from '@/application/enterprise/decision-cost-graphs'
import * as workflow from '@/application/enterprise/use-cases/evaluate-decision-workflow'
import * as portfolio from '@/application/enterprise/use-cases/evaluate-portfolio'
import * as multiAxis from '@/application/enterprise/use-cases/evaluate-decision-multi-axis-sensitivity'
import * as sensitivity from '@/application/enterprise/use-cases/evaluate-decision-sensitivity'
import * as modelCosts from '@/application/enterprise/project-decision-model-candidate-costs'
import { reproduceSupplyChainAtArtifact } from '@/infrastructure/enterprise/supply-chain-engine-registry'
import {
  reproduceDecisionCostGraphs,
  reproduceDecisionSensitivity,
  projectDecisionModelCostsAtArtifact,
} from '@/infrastructure/enterprise/decision-analysis-engine-registry'
import { reproduceDecisionWorkflow } from '@/infrastructure/enterprise/decision-workflow-engine-registry'
import { evaluatePortfolioAtArtifact } from '@/infrastructure/enterprise/portfolio-engine-registry'
import { evaluateDecisionMultiAxisAtArtifact } from '@/infrastructure/enterprise/decision-multi-axis-engine-registry'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { DecisionAnalysisModel } from '@/domain/enterprise/decision-analysis-model'
import {
  sensitivityHasher,
  sensitivityModel,
  sensitivityPolicy,
} from '../../../support/decision-sensitivity'
import { supplyChainFollowupFixture } from '../../../support/supply-chain-followup-fixture'
import { multiAxisSensitivityDocumentFixture } from '../../../support/decision-multi-axis-sensitivity'
import {
  caseRevision,
  makeAlternative,
  decisionPeriod,
  decisionScope,
  uid,
} from '../../domain/enterprise/decision-fixtures'
import { portfolioFixture } from '../../domain/enterprise/portfolio-fixtures'

afterEach(() => vi.restoreAllMocks())
const moduleAt = (name: string) =>
  import(
    /* @vite-ignore */ pathToFileURL(resolve(`src/infrastructure/enterprise/archives/${name}.mjs`))
      .href
  )
const profile = (name: string) => {
  const found = formatPinArchiveProfiles.find((value) => value.name === name)
  if (!found) throw new Error('명시한 보존 profile이 필요합니다.')
  return found
}
const wrongLiveEngine = () => {
  throw new Error('고정된 문서를 현재 계산으로 재현하면 안 됩니다.')
}

it('서식 변경 전 다섯 manifest·원raw 원문·생성기·bundle·선언을 대사하고 변조를 거부합니다', async () => {
  const counts = [72, 64, 21, 23, 33]
  for (const [index, value] of formatPinArchiveProfiles
    .filter((value) => value.name !== 'supply-chain-6e7e61')
    .entries()) {
    const base = `src/infrastructure/enterprise/archives/${value.name}`
    const metadata = JSON.parse(await readFile(`${base}.json`, 'utf8'))
    const bundle = await readFile(`${base}.mjs`, 'utf8'),
      declaration = await readFile(`${base}.d.mts`, 'utf8')
    expect(verifyFormatPinArchive(value.name, metadata, bundle, declaration)).toBe(counts[index])
    expect(() => verifyFormatPinArchive(value.name, metadata, bundle + ' ', declaration)).toThrow()
    const tampered = structuredClone(metadata)
    tampered.sources[0].rawText += ' '
    expect(() => verifyFormatPinArchive(value.name, tampered, bundle, declaration)).toThrow()
    expect(() => verifyFormatPinArchive(value.name, metadata, bundle, declaration + ' ')).toThrow()
  }
})

it('f0536f 공급망 고정 결과는 보관 입력 decoder·계산으로 재현하고 live 엔진을 호출하지 않습니다', async () => {
  const f = await supplyChainFollowupFixture()
  const fixed = {
    ...f.stored.document.inputManifest.input,
    engineArtifactHash: profile('supply-chain-f0536f').artifactHash,
  }
  const document = f.stored.document.result
  vi.spyOn(supplyDraft, 'reproduceSupplyChainComparison').mockImplementation(wrongLiveEngine)
  expect(await reproduceSupplyChainAtArtifact(fixed, document, sensitivityHasher)).toEqual(document)
  expect(() =>
    reproduceSupplyChainAtArtifact(
      { ...fixed, engineArtifactHash: '0'.repeat(64) },
      document,
      sensitivityHasher,
    ),
  ).toThrow()
})

it('b7b562 분석 문서는 보관 그래프 엔진으로 재현하고 live 원문을 읽지 않습니다', async () => {
  const archived: { createArchivedDecisionCostGraphs: typeof graphs.createDecisionCostGraphs } =
    await moduleAt('decision-analysis-b7b562')
  const basis = {
    ...decisionScope,
    serviceId: uid(1),
    period: decisionPeriod,
    currency: 'KRW',
    recognitionBasis: 'period_cost' as const,
    scopeKey: 'direct_api',
  }
  const pin = { kind: 'tca_evaluation' as const, id: 'run-1', payloadHash: 'a'.repeat(64) }
  const document = await archived.createArchivedDecisionCostGraphs(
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
  expect(document.engineArtifactHash).toBe(profile('decision-analysis-b7b562').artifactHash)
  vi.spyOn(graphs, 'createDecisionCostGraphs').mockImplementation(wrongLiveEngine)
  expect(await reproduceDecisionCostGraphs(document, sensitivityHasher)).toEqual(document)
  await expect(
    reproduceDecisionCostGraphs(
      { ...document, engineArtifactHash: '0'.repeat(64) },
      sensitivityHasher,
    ),
  ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
})

it('b7b562 민감도는 보관 evaluator와 계산을 함께 사용하고 live 계산을 호출하지 않습니다', async () => {
  const archived: {
    ArchivedDecisionDemandScenarioEvaluator: typeof sensitivity.DecisionDemandScenarioEvaluator
    evaluateArchivedDecisionSensitivity: typeof sensitivity.evaluateDecisionSensitivity
  } = await moduleAt('decision-analysis-b7b562')
  const model = sensitivityModel(),
    options = { points: ['150001'], searchResolution: '0.000001' }
  const document = await archived.evaluateArchivedDecisionSensitivity(
    sensitivityPolicy(),
    new archived.ArchivedDecisionDemandScenarioEvaluator(model, sensitivityHasher),
    options,
    sensitivityHasher,
  )
  expect(document.engineArtifactHash).toBe(profile('decision-analysis-b7b562').artifactHash)
  vi.spyOn(sensitivity, 'evaluateDecisionSensitivity').mockImplementation(wrongLiveEngine)
  expect(await reproduceDecisionSensitivity(document, model, options, sensitivityHasher)).toEqual(
    document,
  )
})

it('b7b562 모델 비용은 보관 계산 결과를 현재 Money로 읽으며 live 계산을 호출하지 않습니다', async () => {
  const model = sensitivityModel(),
    policy = sensitivityPolicy(),
    ids = [uid(600), uid(601)]
  const fixed: DecisionAnalysisModel = {
    organizationId: model.organizationId,
    dataMode: model.dataMode,
    format: 'ai-cost-dashboard/decision-analysis-model',
    version: 1,
    id: uid(603),
    createdAt: '2026-10-11T00:00:00.000Z',
    createdBy: uid(604),
    modelPolicy: 'decision-analysis-model/1',
    evaluationFingerprint: 'a'.repeat(64),
    sourceManifestHash: 'b'.repeat(64),
    payloadHash: 'c'.repeat(64),
    sourcePins: [],
    publicSnapshotHash: 'd'.repeat(64),
    publicSources: [],
    publicConversion: {
      quotedCurrency: 'KRW',
      reportCurrency: 'KRW',
      fixedRate: '1',
      appliedTo: 'token_prices_only',
      applicationCount: 0,
      roundingPolicy: 'decimal12_half_even',
      prices: [],
    },
    selection: {
      scope: model,
      caseId: uid(605),
      caseRevisionId: uid(606),
      evaluationRunId: uid(607),
      temporalPolicy: 'snapshot_reference',
      fxRevisionId: null,
      demandDomain: { min: '0', max: '220000' },
      demandMultiplier: model.demandMultiplier,
      alternatives: ids.map((id, index) => ({
        alternativeRevisionId: id,
        operatingRevisionId: uid(610 + index),
        inputPriceRevisionId: null,
        outputPriceRevisionId: null,
      })),
    },
    model: {
      ...model,
      segments: [
        {
          ...model.segments[0]!,
          max: '220000',
          alternatives: model.segments[0]!.alternatives.map((a, index) => ({
            ...a,
            id: ids[index]!,
            operating: a.operating ? { ...a.operating, id: ids[index]! } : null,
          })),
        },
      ],
    },
    policy: { ...policy, baselineAlternativeId: ids[0]!, alternativeIds: ids },
  }
  const archived: {
    projectArchivedDecisionModelCandidateCosts: typeof modelCosts.projectDecisionModelCandidateCosts
  } = await moduleAt('decision-analysis-b7b562')
  const selection = { recognitionBasis: 'period_cost' as const, fixedCostClassifications: [] }
  const expected = await archived.projectArchivedDecisionModelCandidateCosts(
    fixed,
    selection,
    sensitivityHasher,
  )
  expect(expected.analysisEngineArtifactHash).toBe(profile('decision-analysis-b7b562').artifactHash)
  vi.spyOn(modelCosts, 'projectDecisionModelCandidateCosts').mockImplementation(wrongLiveEngine)
  const actual = await projectDecisionModelCostsAtArtifact(
    expected.analysisEngineArtifactHash,
    fixed,
    selection,
    sensitivityHasher,
  )
  expect(canonicalJson(actual)).toBe(canonicalJson(expected))
  await expect(
    projectDecisionModelCostsAtArtifact('0'.repeat(64), fixed, selection, sensitivityHasher),
  ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
})

it('5c73a4 workflow의 live Money 입력을 당시 클래스로 읽고 같은 fingerprint를 유지합니다', async () => {
  const archived: {
    evaluateArchivedDecisionWorkflow: typeof workflow.evaluateFixedDecisionWorkflow
  } = await moduleAt('decision-workflow-5c73a4')
  const input = {
    caseRevision,
    alternatives: [makeAlternative(6), makeAlternative(8)],
    tcaInputs: [],
  }
  const before = canonicalJson(input)
  const document = await archived.evaluateArchivedDecisionWorkflow(input, sensitivityHasher)
  expect(document.engineArtifactHash).toBe(profile('decision-workflow-5c73a4').artifactHash)
  vi.spyOn(workflow, 'evaluateFixedDecisionWorkflow').mockImplementation(wrongLiveEngine)
  expect(await reproduceDecisionWorkflow(document, input, sensitivityHasher)).toEqual(document)
  expect(canonicalJson(input)).toBe(before)
})

it('bc4e16 portfolio의 원문 해시와 지문을 별도 bundle로 재현합니다', async () => {
  const archived: { evaluateArchivedPortfolioReview: typeof portfolio.evaluatePortfolioReview } =
    await moduleAt('enterprise-portfolio-bc4e16')
  const input = {
    portfolio: { ...portfolioFixture([]), constraints: [] },
    alternatives: [],
    resources: [],
    usages: [],
    decisionDocuments: [],
  }
  const document = await archived.evaluateArchivedPortfolioReview(input, sensitivityHasher)
  if (document.version !== 2) throw new Error('고정 v2 문서가 필요합니다.')
  expect(document.engineArtifactHash).toBe(profile('enterprise-portfolio-bc4e16').artifactHash)
  vi.spyOn(portfolio, 'evaluatePortfolioReview').mockImplementation(wrongLiveEngine)
  expect(await evaluatePortfolioAtArtifact(document, input, sensitivityHasher)).toEqual(document)
})

it('a64160 다축 계산은 고정 해시로 실행하며 현재 엔진과 고정 원문을 섞지 않습니다', async () => {
  const sample = await multiAxisSensitivityDocumentFixture()
  const policy = sample.inputManifest.fixedPolicy
  const fixed: DecisionAnalysisModel = {
    organizationId: policy.document.organizationId,
    dataMode: policy.document.dataMode,
    format: 'ai-cost-dashboard/decision-analysis-model',
    version: 1,
    id: policy.document.modelId,
    createdAt: policy.adoptedAt,
    createdBy: uid(9),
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
    publicSnapshotHash: 'b'.repeat(64),
    publicSources: [],
    modelPolicy: 'decision-analysis-model/1',
    model: sample.inputManifest.sourceManifest.model,
    policy: sample.inputManifest.policy,
    sourceManifestHash: policy.document.modelSourceManifestHash,
    payloadHash: 'd'.repeat(64),
  }
  const components = sample.inputManifest.sourceManifest.componentScope
  const parameters = {
    axis: 'assumption_scenarios' as const,
    values: [],
    searchResolution: null,
    scenarioIds: policy.document.scenarios.map((value) => value.id),
  }
  const archived: {
    evaluateArchivedDecisionMultiAxisSensitivity: typeof multiAxis.evaluateDecisionMultiAxisSensitivity
  } = await moduleAt('decision-multi-axis-a64160')
  const document = await archived.evaluateArchivedDecisionMultiAxisSensitivity(
    fixed,
    policy,
    components,
    parameters,
    sensitivityHasher,
  )
  expect(document.engineArtifactHash).toBe(profile('decision-multi-axis-a64160').artifactHash)
  vi.spyOn(multiAxis, 'evaluateDecisionMultiAxisSensitivity').mockImplementation(wrongLiveEngine)
  expect(
    await evaluateDecisionMultiAxisAtArtifact(
      document.engineArtifactHash,
      fixed,
      policy,
      components,
      parameters,
      sensitivityHasher,
    ),
  ).toEqual(document)
})
