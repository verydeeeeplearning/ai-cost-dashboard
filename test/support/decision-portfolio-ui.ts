import type {
  DecisionPortfolioView,
  DecisionPortfolioEvaluationView,
} from '@/application/enterprise/dtos/decision-portfolio'
import type { CurrentPortfolioEvaluationDocument } from '@/application/enterprise/dtos/portfolio-evaluation'
import { evaluatePortfolio } from '@/domain/enterprise/portfolio-evaluation'
import {
  portfolioFixture,
  portfolioAlternatives,
  decisionScope,
  metadata,
  uid,
  authorization,
} from '../unit/domain/enterprise/portfolio-fixtures'

/** 서버 DTO 모양의 합성 DOM fixture이며 실제 저장·승인을 뜻하지 않습니다. */
export function decisionPortfolioUiFixture(): DecisionPortfolioView {
  const revision = portfolioFixture([1, 2, 3])
  const raw = evaluatePortfolio({
    portfolio: revision,
    alternatives: portfolioAlternatives,
    resources: [],
    usages: [],
  })
  const result = JSON.parse(JSON.stringify(raw)) as CurrentPortfolioEvaluationDocument['result']
  const document: CurrentPortfolioEvaluationDocument = {
    format: 'ai-cost-dashboard/portfolio-evaluation',
    version: 2,
    engineVersion: 'enterprise-portfolio-2.0.0',
    engineArtifactHash: 'd'.repeat(64),
    inputManifestHash: 'b'.repeat(64),
    resultHash: 'c'.repeat(64),
    fingerprint: 'a'.repeat(64),
    result: {
      ...result,
      inputManifest: {
        ...result.inputManifest,
        engineVersion: 'enterprise-portfolio-2.0.0',
        engineArtifactHash: 'd'.repeat(64),
        workflowCostOverlays: result.inputManifest.workflowCostOverlays,
      },
    },
  }
  const evaluation: DecisionPortfolioEvaluationView = {
    id: uid(700),
    portfolioRevisionId: revision.id,
    createdAt: '2026-10-11T00:00:00Z',
    document,
    display: {
      portfolioName: revision.name,
      portfolioRevisionNo: revision.revisionNo,
      period: revision.period,
      currency: revision.currency,
      selectedChoiceCount: revision.selectedChoiceIds.length,
    },
    choices: revision.choices.map((choice) => ({
      ...choice,
      selected: revision.selectedChoiceIds.includes(choice.id),
      display: {
        caseId: portfolioAlternatives.find((row) => row.id === choice.alternativeRevisionId)!
          .caseRevisionId,
        caseName: `고정 안건 ${revision.choices.indexOf(choice) + 1}`,
        alternativeName: portfolioAlternatives.find(
          (row) => row.id === choice.alternativeRevisionId,
        )!.name,
      },
    })),
    g08: {
      period: revision.period,
      currency: revision.currency,
      costs: document.result.costs,
      constraints: result.constraints,
      humanMinutesByRole: result.humanMinutesByRole,
    },
    g09: { resources: [], usages: [], usageSources: [], technicalSloValidated: false },
  }
  const identity = {
    ...decisionScope,
    id: revision.entityId,
    currentRevisionId: revision.id,
    generation: 1,
    createdAt: evaluation.createdAt,
    updatedAt: evaluation.createdAt,
    createdBy: uid(1),
    archivedAt: null,
  }
  return {
    ...decisionScope,
    portfolio: { identity, revision: JSON.parse(JSON.stringify(revision)) },
    evaluations: {
      items: [
        {
          id: evaluation.id,
          portfolioRevisionId: revision.id,
          createdAt: evaluation.createdAt,
          document,
          display: evaluation.display,
        },
        {
          id: uid(701),
          portfolioRevisionId: revision.id,
          createdAt: evaluation.createdAt,
          document: { ...document, fingerprint: 'e'.repeat(64) },
          display: evaluation.display,
        },
      ],
      nextCursor: null,
    },
    evaluation,
    comparison: null,
    current: {
      decision: null,
      authorization: { ...authorization, limit: { amount: '10000000', currency: 'KRW' } },
      budget: {
        links: [],
        summary: {
          limit: { amount: '10000000', currency: 'KRW' },
          limitUsed: { amount: '4000000', currency: 'KRW' },
          cashPaid: { amount: '0', currency: 'KRW' },
          remaining: { amount: '6000000', currency: 'KRW' },
        },
      },
      matchesSelectedEvaluation: false,
      matchesAuthorizedEvaluation: true,
    },
    claimEligibility: { optimal: false, realizedRoi: false, technicalSloValidated: false },
  }
}
export { uid, metadata }
