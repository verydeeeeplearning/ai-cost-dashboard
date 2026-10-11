import { describe, expect, it } from 'vitest'
import { evaluateDecision } from '@/application/enterprise/use-cases/evaluate-decision'
import { evaluatePortfolioReview } from '@/application/enterprise/use-cases/evaluate-portfolio'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { DecisionWorkflowEvaluationDocument } from '@/application/enterprise/dtos/decision-workflow-evaluation'
import { caseRevision, makeAlternative } from '../../domain/enterprise/decision-fixtures'
import {
  portfolioFixture,
  portfolioAlternatives,
  uid,
} from '../../domain/enterprise/portfolio-fixtures'

describe('고정 workflow 원가 원천의 누락과 UUID 조회', () => {
  it('대문자 선택·평가 UUID에서도 overlay를 적용하며 TCA pin 없는 legacy 금액은 부분합으로 쓰지 않습니다', async () => {
    const hasher = new NodeSha256Hasher()
    const portfolio = portfolioFixture([0])
    const choice = portfolio.choices[0]!
    const alternative = portfolioAlternatives[0]!
    const baseline = { ...makeAlternative(8900), caseRevisionId: choice.caseRevisionId }
    const legacy = await evaluateDecision(
      {
        caseRevision: {
          ...caseRevision,
          id: choice.caseRevisionId,
          entityId: uid(8910),
          baselineAlternativeRevisionId: baseline.id,
          alternativeRevisionIds: [baseline.id, alternative.id],
        },
        alternatives: [baseline, alternative],
      },
      hasher,
    )
    const result = {
      ...legacy.result,
      fullTcaRanking: null,
      selectionRecommended: false as const,
      inputManifest: {
        engineVersion: 'decision-workflow/1' as const,
        engineArtifactHash: 'f'.repeat(64),
        caseInput: legacy.result.inputManifest,
        comparisonScope: {
          period: portfolio.period,
          currency: portfolio.currency,
          costBasis: 'period_cost' as const,
          outcomeDefinitionRevisionId: alternative.outcomeDefinitionRevisionId,
          requirementRevisionId: alternative.requirementRevisionId,
        },
        tcaInputs: [],
      },
    }
    const inputManifestHash = await hasher.sha256Hex(canonicalJson(result.inputManifest))
    const resultHash = await hasher.sha256Hex(canonicalJson(result))
    const document: DecisionWorkflowEvaluationDocument = {
      format: 'ai-cost-dashboard/decision-workflow-evaluation',
      version: 1,
      engineVersion: 'decision-workflow/1',
      engineArtifactHash: 'f'.repeat(64),
      inputManifestHash,
      resultHash,
      fingerprint: await hasher.sha256Hex(
        canonicalJson({ engineVersion: 'decision-workflow/1', inputManifestHash, resultHash }),
      ),
      result,
    }
    const id = 'abcdef01-0000-4000-8000-000000000123'
    const runId = 'abcdef02-0000-4000-8000-000000000123'
    const evaluation = await evaluatePortfolioReview(
      {
        portfolio: {
          ...portfolio,
          selectedChoiceIds: [id.toUpperCase()],
          choices: portfolio.choices.map((row) =>
            row.id === choice.id
              ? {
                  ...row,
                  id,
                  evaluationRunId: runId.toUpperCase(),
                  evaluationFingerprint: document.fingerprint,
                }
              : row,
          ),
        },
        alternatives: portfolioAlternatives,
        resources: [],
        usages: [],
        decisionDocuments: [{ evaluationRunId: runId, document }],
        workflowTcaSources: [],
      },
      hasher,
    )
    expect(evaluation.result.inputManifest.workflowCostOverlays).toHaveLength(1)
    expect(evaluation.result.costs.period_cost.status).toBe('unknown')
    expect('knownPartial' in evaluation.result.costs.period_cost).toBe(false)
    expect(evaluation.result.costScope).toBe('unknown')
  })
})
