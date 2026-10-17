import { randomUUID } from 'node:crypto'
import type { DecisionWorkspaceDto } from '@/application/enterprise/dtos/decision-workspace'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  DecisionAnalysisJobView,
  LegacyDecisionAnalysisJobResult,
} from '@/application/enterprise/dtos/decision-analysis-jobs'
import type { DecisionAnalysisStatus } from '@/application/enterprise/dtos/decision-analysis-status'
import { createDecisionCostGraphs } from '@/application/enterprise/decision-cost-graphs'
import {
  DecisionDemandScenarioEvaluator,
  evaluateDecisionSensitivity,
} from '@/application/enterprise/use-cases/evaluate-decision-sensitivity'
import { costGraphsInput } from './decision-analysis-graphs'
import { decisionWorkspaceScreenFixture } from './decision-workspace-screen'
import type { DecisionReviewRequestList } from '@/application/enterprise/dtos/decision-review-request'
import type { DecisionLaborOptions } from '@/application/enterprise/dtos/decision-labor-options'
import type { DecisionModelCostPreview } from '@/application/enterprise/dtos/decision-model-cost-preview'
import {
  sensitivityAlternative,
  sensitivityHasher,
  sensitivityModel,
  sensitivityPolicy,
} from './decision-sensitivity'

/** 표시 시험 데이터입니다. 실제 고정 문서를 저장하거나 기존 지문을 수정하지 않습니다. */
export async function uiuxHostileFixture(
  source?: DecisionWorkspaceDto,
  fixtureScope?: EnterpriseScope,
) {
  const original = source ?? (await decisionWorkspaceScreenFixture(fixtureScope))
  if (
    fixtureScope &&
    (original.context.organizationId !== fixtureScope.organizationId ||
      original.context.dataMode !== fixtureScope.dataMode)
  )
    throw new Error('표시 fixture와 요청 조직의 문맥이 다릅니다.')
  const scope = {
    organizationId: original.context.organizationId,
    dataMode: original.context.dataMode,
  }
  const names = [
    '아시아 고객 상담 품질 검토와 야간 운영 인수 조건을 포함한 공동 운영 전환 비용 분석 검토 자료 최종본 — 서울센터',
    '아시아 고객 상담 품질 검토와 야간 운영 인수 조건을 포함한 공동 운영 전환 비용 분석 검토 자료 최종본 — 싱가포르센터',
    '2026년10월아시아고객상담전환비용근거야간운영품질검토재투입계획싱가포르센터',
  ] as const
  if (names.some((name) => name.length > 100))
    throw new Error('대안 이름의100자 한도를 초과했습니다.')
  const seed = original.decisionCase.alternatives[0]
  if (!seed) throw new Error('실제 legacy workspace에 원래 대안이 없습니다.')
  const ids = [seed.id, original.decisionCase.alternatives[1]?.id ?? randomUUID(), randomUUID()]
  const workspace: DecisionWorkspaceDto = {
    ...original,
    decisionCase: {
      ...original.decisionCase,
      alternatives: ids.map((id, index) => ({ ...seed, id, name: names[index]! })),
    },
  }
  const model = sensitivityModel()
  const fixedModel = {
    ...model,
    ...scope,
    segments: model.segments.map((segment, index) => ({
      ...segment,
      alternatives: ids.map((id, alternative) => {
        const value = sensitivityAlternative(
          id,
          alternative === 2 ? '70.0000001' : '70',
          '3000000',
          '1400000',
        )
        return {
          ...value,
          operating: { ...value.operating, assumptions: { ...value.operating.assumptions, scope } },
          fixedCash:
            index === 1 && alternative === 2
              ? null
              : {
                  ...value.fixedCash,
                  ...scope,
                  flows: value.fixedCash.flows.map((flow) => ({ ...flow, ...scope })),
                },
        }
      }),
    })),
  }
  const policy = {
    ...sensitivityPolicy(),
    ...scope,
    baselineAlternativeId: ids[0]!,
    alternativeIds: ids,
  }
  const graphInput = costGraphsInput()
  const scopedGraphInput = {
    ...graphInput,
    before: { ...graphInput.before, ...scope },
    after: { ...graphInput.after, ...scope },
    trend: graphInput.trend.map((point) => ({ ...point, ...scope })),
  }
  const [costGraphs, sensitivity] = await Promise.all([
    createDecisionCostGraphs(scopedGraphInput, sensitivityHasher),
    evaluateDecisionSensitivity(
      policy,
      new DecisionDemandScenarioEvaluator(fixedModel, sensitivityHasher),
      { points: ['100000', '100001', '150000', '150001', '200000'], searchResolution: '0.000001' },
      sensitivityHasher,
    ),
  ])
  const makeJob = async (kind: 'cost_graphs' | 'sensitivity'): Promise<DecisionAnalysisJobView> => {
    const document = kind === 'cost_graphs' ? costGraphs : sensitivity
    const jobId = randomUUID()
    const input = {
      ...scope,
      caseId: original.context.caseId,
      caseRevisionId: original.decisionCase.revision.id,
      evaluationRunId: original.context.evaluationRunId,
      evaluationFingerprint: original.basis.fingerprint,
      comparisonEvaluationRunId: null,
      comparisonEvaluationFingerprint: null,
      sourceManifestHash: document.inputManifestHash,
      engineArtifactHash: document.engineArtifactHash,
      engineVersion: document.engineVersion,
      policyVersion: 'display-fixture-only',
      analysisKind: kind,
      parameters:
        kind === 'cost_graphs'
          ? { axis: 'none' as const, values: [], searchResolution: null }
          : {
              axis: 'monthly_demand' as const,
              values: ['100000', '100001', '150000', '150001', '200000'],
              searchResolution: '0.000001',
            },
    }
    const inputHash = await sensitivityHasher.sha256Hex(JSON.stringify(input))
    const output: LegacyDecisionAnalysisJobResult['output'] =
      kind === 'cost_graphs'
        ? { analysisKind: 'cost_graphs', document: costGraphs }
        : { analysisKind: 'sensitivity', document: sensitivity }
    const result: LegacyDecisionAnalysisJobResult = {
      ...scope,
      format: 'ai-cost-dashboard/decision-analysis-job-result',
      version: 1,
      id: randomUUID(),
      jobId,
      inputHash,
      engineArtifactHash: document.engineArtifactHash,
      analysisKind: kind,
      output,
      resultHash: document.resultHash,
      payloadHash: await sensitivityHasher.sha256Hex(JSON.stringify(output)),
      createdBy: randomUUID(),
      createdAt: original.freshness.generatedAt,
    }
    return {
      ...scope,
      jobId,
      state: 'completed',
      input,
      inputHash,
      result,
      attempt: 1,
      maxAttempts: 3,
      availableAt: result.createdAt,
      leaseUntil: null,
      errorCode: null,
    }
  }
  const [costJob, sensitivityJob] = await Promise.all([
    makeJob('cost_graphs'),
    makeJob('sensitivity'),
  ])
  const status: DecisionAnalysisStatus = {
    format: 'ai-cost-dashboard/decision-analysis-status',
    context: {
      ...scope,
      caseId: original.context.caseId,
      evaluationRunId: original.context.evaluationRunId,
    },
    startAvailable: { cost_graphs: false, sensitivity: false },
    sensitivityModel: null,
    comparisonEvaluations: [],
    jobs: { cost_graphs: costJob, sensitivity: sensitivityJob },
  }
  const reviewRequests: DecisionReviewRequestList = {
    ...scope,
    caseId: original.context.caseId,
    caseRevisionId: original.context.caseRevisionId,
    evaluationRunId: original.context.evaluationRunId,
    evaluationFingerprint: original.basis.fingerprint,
    canCreate: false,
    canCreateReasonCode: 'DISPLAY_FIXTURE_ONLY',
    items: [],
    reviewerOptions: { users: [], roles: [] },
    reviewedMeans: 'review_only',
  }
  const laborOptions: DecisionLaborOptions = {
    format: 'ai-cost-dashboard/decision-labor-options',
    context: {
      ...scope,
      caseId: original.context.caseId,
      caseRevisionId: original.context.caseRevisionId,
      evaluationRunId: original.context.evaluationRunId,
    },
    selection: null,
    fixedModel: null,
    reasonCodes: ['DISPLAY_FIXTURE_ONLY'],
    alternatives: [],
    references: [],
  }
  const modelCosts: DecisionModelCostPreview = {
    format: 'ai-cost-dashboard/decision-model-cost-preview',
    context: {
      ...scope,
      caseId: original.context.caseId,
      evaluationRunId: original.context.evaluationRunId,
    },
    startAvailable: false,
    reasonCodes: ['DISPLAY_FIXTURE_ONLY'],
    applied: [],
    model: null,
  }
  return {
    workspace,
    reviewRequests,
    laborOptions,
    modelCosts,
    status,
    jobs: [costJob, sensitivityJob],
    costGraphs,
    sensitivity,
    names,
    ids,
    provenance: {
      displayStub: true,
      realDatabaseReadVerified: false,
      realUserRightsVerified: false,
      workspaceSource: 'decisionWorkspaceScreenFixture workflow generator; API response stub only',
      realServerStored: false,
      originalEvaluationDocumentModified: false,
    },
  }
}
