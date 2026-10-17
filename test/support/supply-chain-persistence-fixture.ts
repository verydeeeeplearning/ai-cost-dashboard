import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createDecisionQualityBrowserFixture } from './decision-workspace-browser-fixture'
import { registerSupplyChainScenarioFixture } from './registered-supply-chain-scenario-fixture'
import { callRoute } from './http'
import { RegisteredSupplyChainComparisonHydrator } from '@/application/enterprise/registered-supply-chain-hydrator'
import {
  createDecisionAnalysisServices,
  createDecisionAnalysisJobRoutes,
} from '@/infrastructure/http/routes/enterprise-decision-analysis-jobs-api'
import { createSupplyChainAnalysisRoutes } from '@/infrastructure/http/routes/enterprise-supply-chain-analysis-api'
import type { EnterpriseDecisionApiDependencies } from '@/infrastructure/http/routes/enterprise-decisions-api'
import type { DecisionAnalysisJobView } from '@/application/enterprise/dtos/decision-analysis-jobs'
import type { StoredSupplyChainEvaluation } from '@/application/enterprise/dtos/supply-chain-evaluation'
import type {
  DecisionCaseFieldsDto,
  DecisionCaseViewDto,
} from '@/application/enterprise/dtos/decisions'

/** 기존 정상 저장 fixture에 같은 업무의 등록 선언과 원문 capture만 추가합니다. */
export async function createSupplyChainPersistenceFixture() {
  const fixture = await createDecisionQualityBrowserFixture()
  try {
    const { scope, caseId, evaluationRunId } = fixture.bootstrap
    const deps: EnterpriseDecisionApiDependencies = {
      ...fixture.deps,
      supplyChainHydrator: new RegisteredSupplyChainComparisonHydrator({
        hasher: fixture.deps.hasher,
      }),
    }
    const api = supplyChainPersistenceServices(deps)
    const old = await deps.unitOfWork.readSnapshot((tx) =>
      tx.evaluations.getWorkflowById(scope, evaluationRunId),
    )
    assert(old, '구형 고정 문서가 필요합니다.')
    const view = await api.services.decisions.read(fixture.context, { scope, caseId })
    const alternative = view.alternatives.find((value) => value.changeType === 'api')
    assert(alternative?.requirementRevisionId, '같은 업무의 실제 요구 개정이 필요합니다.')
    const requirementRevisionId = alternative.requirementRevisionId
    const setup = fixture.qualitySetup
    assert(setup.definition.unit === 'item' || setup.definition.unit === 'request')
    const unit = setup.definition.unit
    assert(fixture.context.actor.kind === 'user')
    const actorId = fixture.context.actor.userId
    const scenarioId = randomUUID()
    const registered = await deps.unitOfWork.writeSnapshot((tx) =>
      registerSupplyChainScenarioFixture({
        repository: tx.evidence,
        hasher: deps.hasher,
        scope,
        nextId: randomUUID,
        scenarioId,
        declaration: {
          format: 'registered-supply-chain-scenario',
          version: 1,
          caseRevisionId: view.revision.id,
          alternativeRevisionId: alternative.id,
          requirementRevisionId,
          applicabilityRevisionId: randomUUID(),
          mode: 'realtime',
          supplyKind: 'model_endpoint',
          demand: '100',
          hours: '1',
          configuration: {
            modelKey: 'synthetic-backup-model',
            engineKey: 'synthetic-backup-engine',
            precisionKey: 'bf16',
            inputTokens: 1000,
            outputTokens: 100,
            concurrency: 1,
            configurationHash: 'a'.repeat(64),
          },
          probe: null,
          topology: null,
          deadline: null,
          failureDomainKeys: ['synthetic-region-a'],
          reserveFailureDomainKeys: [],
        },
        serviceId: setup.service.service.id,
        serviceRevisionId: setup.service.revision.id,
        actorId,
        at: fixture.context.now.toISOString(),
        observedProbe: false,
        probeUnit: unit,
      }),
    )
    return {
      fixture,
      deps,
      api,
      old,
      oldBytes: JSON.stringify(old),
      view,
      registered,
      scope,
      caseId,
      params: { organizationId: scope.organizationId, caseId },
      base: `/api/organizations/${scope.organizationId}/enterprise/decision-cases/${caseId}`,
      body: {
        dataMode: 'demo' as const,
        contractVersion: 'token-supply-chain/1' as const,
        expectedCaseRevisionId: view.revision.id,
        expectedCostBasis: view.revision.costBasis,
        scenarioIds: [scenarioId],
      },
      close: fixture.close,
    }
  } catch (error) {
    await fixture.close()
    throw error
  }
}

export function supplyChainPersistenceServices(deps: EnterpriseDecisionApiDependencies) {
  return {
    services: createDecisionAnalysisServices(deps),
    routes: createSupplyChainAnalysisRoutes(deps),
    jobs: createDecisionAnalysisJobRoutes(deps),
  }
}

export async function completeSupplyChainPersistenceJob(
  f: Awaited<ReturnType<typeof createSupplyChainPersistenceFixture>>,
  api = f.api,
  enqueueKey = randomUUID(),
) {
  const queuedResponse = await callRoute(
    api.routes.supplyChainAnalyses,
    f.fixture.f.request(`${f.base}/supply-chain-analyses`, 'POST', f.body, enqueueKey),
    f.params,
  )
  assert.equal(queuedResponse.status, 202, 'N06의 실제 저장이 필요합니다.')
  const queued = queuedResponse.body as DecisionAnalysisJobView
  const completedResponse = await callRoute(
    api.jobs.analysisJobsRun,
    f.fixture.f.request(
      `/api/organizations/${f.scope.organizationId}/enterprise/analysis-jobs/${queued.jobId}/run`,
      'POST',
      { dataMode: 'demo' },
    ),
    { ...f.params, jobId: queued.jobId },
  )
  assert.equal(completedResponse.status, 200, '실제 result2 저장이 필요합니다.')
  const completed = completedResponse.body as DecisionAnalysisJobView
  assert(completed.result?.version === 2, '결과 형식2가 필요합니다.')
  const result = completed.result
  return {
    queued,
    completed,
    result,
    enqueueKey,
    freezeBody: {
      dataMode: 'demo' as const,
      contractVersion: 'token-supply-chain/1' as const,
      expectedCaseRevisionId: f.body.expectedCaseRevisionId,
      completedJobId: queued.jobId,
      expectedInputHash: queued.inputHash,
      expectedResultHash: result.resultHash,
      expectedProjectionHash: result.output.document.projectionHash,
      expectedSourceManifestHash: result.output.document.sourceManifestHash,
    },
  }
}

export async function freezeSupplyChainPersistenceJob(
  f: Awaited<ReturnType<typeof createSupplyChainPersistenceFixture>>,
  completed: Awaited<ReturnType<typeof completeSupplyChainPersistenceJob>>,
  freezeKey = randomUUID(),
) {
  const response = await callRoute(
    f.api.routes.supplyChainFreeze,
    f.fixture.f.request(
      `${f.base}/evaluations/workflow/supply-chain`,
      'POST',
      completed.freezeBody,
      freezeKey,
    ),
    f.params,
  )
  assert.equal(response.status, 201, 'N07의 실제 고정이 필요합니다.')
  return { frozen: response.body as StoredSupplyChainEvaluation, freezeKey }
}

/** 기존 revise의 서버 원천·경제 사건 키를 그대로 전달합니다. */
export function supplyChainCaseRevisionFields(view: DecisionCaseViewDto): DecisionCaseFieldsDto {
  const r = view.revision
  return {
    name: r.name,
    purpose: r.purpose,
    decisionType: r.decisionType,
    ownerRole: r.ownerRole,
    targets: r.targets,
    period: r.period,
    currency: r.currency,
    costBasis: r.costBasis,
    outcomeDefinitionRevisionId: r.outcomeDefinitionRevisionId,
    requirementRevisionId: r.requirementRevisionId,
    costBoundaryRevisionId: r.costBoundaryRevisionId,
    deadline: r.deadline,
    reviewPolicyRevisionId: r.reviewPolicyRevisionId,
    constraints: r.constraints,
    baselineKey:
      view.alternatives.find((v) => v.id === r.baselineAlternativeRevisionId)?.id ?? null,
    candidates: view.alternatives.map((v) => ({
      key: v.id,
      alternativeId: v.entityId,
      name: v.name,
      changeType: v.changeType,
      period: v.period,
      costCoverage: v.costCoverage,
      missingCostFields: v.missingCostFields,
      qualityRatio: v.qualityRatio,
      outcome: v.outcome,
      assumptions: v.assumptions,
      evidence: v.evidence,
      ...(v.workloadResultBindings === undefined
        ? {}
        : { workloadResultBindings: v.workloadResultBindings }),
      ...(v.publicEvidenceTransfer === undefined
        ? {}
        : { publicEvidenceTransfer: v.publicEvidenceTransfer }),
      serverResolvedOrigin: {
        syntheticDependency: v.syntheticDependency,
        outcomeConfidence: v.outcome.status === 'calculated' ? v.outcome.confidence : null,
        economicEventIds: v.components.map((c) => c.costLines.map((l) => l.economicEventId)),
        appliedEffectRefs: v.components.map((c) => c.appliedEffectRefs),
        costLineProvenances: v.components.map((c) => c.costLines.map((l) => l.provenance)),
      },
      components: v.components.map((c) => ({
        target: c.target,
        execution: c.execution,
        period: c.period,
        humanMinutes: c.humanMinutes,
        costLines: c.costLines.map((l) => ({
          economicEventKey: l.economicEventId,
          sourceLineKey: l.sourceLineKey,
          recognitionBasis: l.recognitionBasis,
          period: l.period,
          inclusion: l.inclusion,
          exclusionReason: l.exclusionReason,
          includedInEconomicEventKey: l.includedInEconomicEventId,
          cost: l.cost,
        })),
      })),
    })),
  }
}
