import { randomUUID } from 'node:crypto'
import type {
  DecisionCaseFieldsDto,
  DecisionTargetInputDto,
} from '@/application/enterprise/dtos/decisions'
import type { DecisionAnalysisJobView } from '@/application/enterprise/dtos/decision-analysis-jobs'
import type { StoredDecisionWorkflowEvaluation } from '@/application/enterprise/ports/enterprise-evaluation-repository'
import type { DecisionTarget } from '@/domain/enterprise/decision-case'
import { callRoute } from '../../../support/http'
import { expect, it } from 'vitest'
import { HydrateDecisionCostGraphs } from '@/application/enterprise/use-cases/hydrate-decision-cost-graphs'
import { PublishedDecisionAnalysisPublicInputs } from '@/infrastructure/enterprise/published-decision-analysis-public-inputs'
import { createDecisionPlanningBrowserFixture } from '../../../support/decision-workspace-browser-fixture'

it('정상 고정 계획 평가가 G02에 모델 API 조건부 그룹을 실제 공급하고 TCA·캐시 미확인을 보존합니다', async () => {
  const f = await createDecisionPlanningBrowserFixture()
  try {
    const reader = new HydrateDecisionCostGraphs({
      unitOfWork: f.unitOfWork,
      hasher: f.deps.hasher,
      workflowReader: f.decisions,
      modelReferences: f.hydrator,
      publicReferences: new PublishedDecisionAnalysisPublicInputs(f.unitOfWork),
      requestNow: () => f.context.now,
    })
    const result = await reader.execute(f.context, {
      ...f.bootstrap,
      comparisonEvaluationRunId: f.bootstrap.evaluationRunId,
    })
    expect(result.graphInput.waterfall.groups).toHaveLength(1)
    expect(result.graphInput.waterfall.groups[0]?.key).toBe('fixed-model-api')
    expect(result.reasons).toContain('FIXED_MODEL_API_CONDITIONAL_COUNTERFACTUAL')
    expect(result.graphs.result.causalAttribution).toBe(false)
    expect(result.graphs.result.waterfall.opening).toBe(
      result.graphInput.waterfall.opening.complete
        ? result.graphInput.waterfall.opening.amount
        : null,
    )
    expect(result.graphs.result.waterfall.closing).toBe(
      result.graphInput.waterfall.closing.complete
        ? result.graphInput.waterfall.closing.amount
        : null,
    )
    expect(result.graphInput.waterfall.groups[0]?.factorSources.cache).toEqual([])
    expect(result.graphs.result.waterfall.steps[3]?.amount).toBeNull()
    // UI가 실제로 제공하는 이전 평가 옵션을 선택해 정상 HTTP job receipt까지 연결합니다.
    const view = await f.decisions.read(f.context, {
      scope: f.bootstrap.scope,
      caseId: f.bootstrap.caseId,
    })
    const r = view.revision
    const target = (value: DecisionTarget): DecisionTargetInputDto => {
      const { organizationId: ignoredOrg, dataMode: ignoredMode, ...fields } = value
      void ignoredOrg
      void ignoredMode
      return fields
    }
    const fields: DecisionCaseFieldsDto = {
      name: `${r.name} 후속 검토`,
      purpose: r.purpose,
      decisionType: r.decisionType,
      ownerRole: r.ownerRole,
      targets: r.targets.map(target),
      period: r.period,
      currency: r.currency,
      costBasis: r.costBasis,
      outcomeDefinitionRevisionId: r.outcomeDefinitionRevisionId,
      requirementRevisionId: r.requirementRevisionId,
      costBoundaryRevisionId: r.costBoundaryRevisionId,
      deadline: r.deadline,
      reviewPolicyRevisionId: r.reviewPolicyRevisionId,
      constraints: r.constraints,
      baselineKey: 'base',
      candidates: view.alternatives.map((a, index) => ({
        key: index ? `candidate-${index}` : 'base',
        alternativeId: a.entityId,
        name: a.name,
        changeType: a.changeType,
        period: a.period,
        costCoverage: a.costCoverage,
        missingCostFields: a.missingCostFields,
        qualityRatio: a.qualityRatio,
        outcome: a.outcome,
        assumptions: a.assumptions,
        evidence: a.evidence,
        components: a.components.map((c) => ({
          target: c.target ? target(c.target) : null,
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
    const revised = await f.decisions.revise(f.context, {
      scope: f.bootstrap.scope,
      caseId: f.bootstrap.caseId,
      expectedRevisionId: r.id,
      expectedGeneration: view.decisionCase.generation,
      fields,
      logicalCommandId: randomUUID(),
    })
    const params = { organizationId: f.bootstrap.scope.organizationId, caseId: f.bootstrap.caseId }
    const path = `/api/organizations/${params.organizationId}/enterprise/decision-cases/${params.caseId}`
    const saved = await callRoute(
      f.autoRoutes.decisionWorkflowAutomaticFreeze,
      f.f.request(`${path}/evaluations/workflow/automatic`, 'POST', {
        dataMode: 'demo',
        expectedCaseRevisionId: revised.revision.id,
      }),
      params,
    )
    expect(saved.status).toBe(201)
    const next = saved.body as StoredDecisionWorkflowEvaluation
    expect(next.id).not.toBe(f.bootstrap.evaluationRunId)
    const { scope: ignoredScope, caseId: ignoredCase, ...originalModel } = f.planning.modelSelection
    void ignoredScope
    void ignoredCase
    const model = await callRoute(
      f.analysisJobs.analysisModelFix,
      f.f.request(`${path}/analysis-models`, 'POST', {
        ...originalModel,
        dataMode: 'demo',
        evaluationRunId: next.id,
        caseRevisionId: revised.revision.id,
        alternatives: originalModel.alternatives.map((binding, index) => ({
          ...binding,
          alternativeRevisionId: revised.alternatives[index]!.id,
        })),
      }),
      params,
    )
    expect(model.status).toBe(201)
    const status = await callRoute(
      f.analysisJobs.analysisJobsStatus,
      f.f.request(`${path}/analysis-jobs?dataMode=demo&evaluationRunId=${next.id}`),
      params,
    )
    expect(status.status).toBe(200)
    expect(status.body).toMatchObject({
      comparisonEvaluations: expect.arrayContaining([
        expect.objectContaining({ id: f.bootstrap.evaluationRunId }),
      ]),
    })
    const queued = await callRoute(
      f.analysisJobs.analysisJobsEnqueue,
      f.f.request(
        `${path}/analysis-jobs`,
        'POST',
        {
          dataMode: 'demo',
          expectedCaseRevisionId: revised.revision.id,
          evaluationRunId: next.id,
          evaluationFingerprint: next.document.fingerprint,
          comparisonEvaluationRunId: f.bootstrap.evaluationRunId,
          analysisKind: 'cost_graphs',
          parameters: { axis: 'none', values: [], searchResolution: null },
        },
        randomUUID(),
      ),
      params,
    )
    expect(queued.status).toBe(202)
    const job = queued.body as DecisionAnalysisJobView
    const jobPath = `/api/organizations/${params.organizationId}/enterprise/analysis-jobs/${job.jobId}`
    const completed = await callRoute(
      f.analysisJobs.analysisJobsRun,
      f.f.request(`${jobPath}/run`, 'POST', { dataMode: 'demo' }),
      { organizationId: params.organizationId, jobId: job.jobId },
    )
    expect(completed.status).toBe(200)
    const receipt = completed.body as DecisionAnalysisJobView
    expect(receipt.state).toBe('completed')
    expect(receipt.result?.output.analysisKind).toBe('cost_graphs')
    if (receipt.result?.output.analysisKind !== 'cost_graphs')
      throw new Error('정상 G02 receipt가 없습니다.')
    expect(receipt.result.output.document.inputManifest.waterfall.groups).toHaveLength(1)
    expect(receipt.result.output.document.inputManifest.waterfall.groups[0]?.key).toBe(
      'fixed-model-api',
    )
    expect(receipt.result.output.document.result.causalAttribution).toBe(false)
    expect(receipt.result.output.document.result.waterfall.steps[3]?.amount).toBeNull()
    const read = await callRoute(
      f.analysisJobs.analysisJobsRead,
      f.f.request(`${jobPath}?dataMode=demo`),
      { organizationId: params.organizationId, jobId: job.jobId },
    )
    expect(read.status).toBe(200)
    expect(read.body).toEqual(receipt)
  } finally {
    await f.close()
  }
}, 180000)
