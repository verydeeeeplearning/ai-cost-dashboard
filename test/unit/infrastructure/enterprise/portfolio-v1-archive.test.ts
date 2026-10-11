import { describe, expect, it } from 'vitest'
import { evaluateArchivedPortfolioReview } from '@/infrastructure/enterprise/archives/enterprise-portfolio-v1.mjs'
import { evaluatePortfolioReview } from '@/application/enterprise/use-cases/evaluate-portfolio'
import { evaluateDecision } from '@/application/enterprise/use-cases/evaluate-decision'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { parsePortfolioEvaluationDocument } from '@/infrastructure/persistence/enterprise-portfolio-evaluation-schema'
import { caseRevision, makeAlternative } from '../../domain/enterprise/decision-fixtures'
import {
  portfolioFixture,
  portfolioAlternatives,
  uid,
} from '../../domain/enterprise/portfolio-fixtures'

describe('원본 portfolio v1 보관 실행', () => {
  it('원래 문자열 문서·fingerprint를 재현하고 신규 v2와 금액이 같아도 원문 계약을 구분합니다', async () => {
    const hasher = new NodeSha256Hasher()
    const portfolio = portfolioFixture([0])
    const choice = portfolio.choices[0]!
    const alternative = portfolioAlternatives[0]!
    const baseline = { ...makeAlternative(8800), caseRevisionId: choice.caseRevisionId }
    const document = await evaluateDecision(
      {
        caseRevision: {
          ...caseRevision,
          id: choice.caseRevisionId,
          entityId: uid(8810),
          baselineAlternativeRevisionId: baseline.id,
          alternativeRevisionIds: [baseline.id, alternative.id],
        },
        alternatives: [baseline, alternative],
      },
      hasher,
    )
    const input = {
      portfolio: {
        ...portfolio,
        choices: portfolio.choices.map((row) =>
          row.id === choice.id ? { ...row, evaluationFingerprint: document.fingerprint } : row,
        ),
      },
      alternatives: portfolioAlternatives,
      resources: [],
      usages: [],
      decisionDocuments: [{ evaluationRunId: choice.evaluationRunId, document }],
    }
    const old = await evaluateArchivedPortfolioReview(input, hasher)
    expect(old.version).toBe(1)
    expect(old.engineVersion).toBe('enterprise-portfolio-1.0.0')
    expect(old.result.costs.period_cost).toEqual({
      status: 'calculated',
      value: { amount: '4000000', currency: 'KRW' },
    })
    expect(parsePortfolioEvaluationDocument(old)).toEqual(old)
    expect(await evaluateArchivedPortfolioReview(input, hasher)).toEqual(old)
    const current = await evaluatePortfolioReview(input, hasher)
    expect(current.version).toBe(2)
    expect(current.result.costs).toEqual(old.result.costs)
    expect(current.fingerprint).not.toBe(old.fingerprint)
    expect('workflowCostOverlays' in old.result.inputManifest).toBe(false)
    expect(parsePortfolioEvaluationDocument(current)).toEqual(current)
  })
})
