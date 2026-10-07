import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { evaluateDecision } from '@/application/enterprise/use-cases/evaluate-decision'
import { evaluatePortfolioReview } from '@/application/enterprise/use-cases/evaluate-portfolio'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { caseRevision, makeAlternative } from '../../domain/enterprise/decision-fixtures'
import {
  portfolioFixture,
  portfolioAlternatives,
  uid,
  won,
} from '../../domain/enterprise/portfolio-fixtures'

async function fixedInput() {
  const hasher = new Sha256Hasher()
  const portfolio = portfolioFixture([0, 2, 3])
  const decisionDocuments = await Promise.all(
    portfolio.choices.map(async (choice, index) => {
      const alternative = portfolioAlternatives[index]!
      const baseline = {
        ...makeAlternative(8000 + index * 2),
        caseRevisionId: choice.caseRevisionId,
      }
      const document = await evaluateDecision(
        {
          caseRevision: {
            ...caseRevision,
            id: choice.caseRevisionId,
            entityId: uid(2000 + index),
            baselineAlternativeRevisionId: baseline.id,
            alternativeRevisionIds: [baseline.id, alternative.id],
          },
          alternatives: [baseline, alternative],
        },
        hasher,
      )
      return { evaluationRunId: choice.evaluationRunId, document }
    }),
  )
  return {
    portfolio: {
      ...portfolio,
      choices: portfolio.choices.map((choice, index) => ({
        ...choice,
        evaluationFingerprint: decisionDocuments[index]!.document.fingerprint,
      })),
    },
    alternatives: portfolioAlternatives,
    resources: [],
    usages: [],
    decisionDocuments,
  }
}

describe('포트폴리오의 고정 안건 연결과 문자열 금액 문서', () => {
  it('실제 안건 평가 문서를 소비하고 클래스 없는 DTO·manifest·결과·fingerprint를 저장 가능한 JSON으로 만든다', async () => {
    const input = await fixedInput()
    const document = await evaluatePortfolioReview(input, new Sha256Hasher())
    expect(document.result.costs.cash).toEqual({
      status: 'calculated',
      value: { amount: '10000000', currency: 'KRW' },
    })
    expect(document.result.humanMinutesByRole.engineer).toBe('7800')
    expect(JSON.parse(JSON.stringify(document))).toEqual(document)
    expect(createHash('sha256').update(canonicalJson(document.result)).digest('hex')).toBe(
      document.resultHash,
    )
    expect(document.result.claimEligibility.realizedRoi).toBe(false)
    expect(document.result.claimEligibility.organizationUnitCost).toBe(false)
    expect('benefitTotal' in document.result).toBe(false)
    const reordered = await evaluatePortfolioReview(
      {
        ...input,
        portfolio: {
          ...input.portfolio,
          choices: input.portfolio.choices.toReversed(),
          selectedChoiceIds: input.portfolio.selectedChoiceIds.toReversed(),
          constraints: input.portfolio.constraints.toReversed(),
        },
        alternatives: input.alternatives.toReversed(),
        decisionDocuments: input.decisionDocuments.toReversed(),
      },
      new Sha256Hasher(),
    )
    expect(reordered.fingerprint).toBe(document.fingerprint)
  })
  it('서로 다른 기준안과 기간별 한도는 같은 숫자 결과여도 다른 고정fingerprint다', async () => {
    const input = await fixedInput(),
      hasher = new Sha256Hasher()
    const source = await evaluatePortfolioReview(input, hasher)
    const baseline = await evaluatePortfolioReview(
      { ...input, portfolio: { ...input.portfolio, baselineRevisionId: uid(9999) } },
      hasher,
    )
    expect(baseline.fingerprint).not.toBe(source.fingerprint)
    const limit = await evaluatePortfolioReview(
      {
        ...input,
        portfolio: {
          ...input.portfolio,
          constraints: input.portfolio.constraints.map((row) =>
            row.kind === 'cash' ? { ...row, limit: won('10000001') } : row,
          ),
        },
      },
      hasher,
    )
    expect(limit.fingerprint).not.toBe(source.fingerprint)
  })
  it('고정 안건 원문 해시·fingerprint·조직·mode가 다르면 계산 전에 거부한다', async () => {
    const input = await fixedInput(),
      hasher = new Sha256Hasher()
    await expect(
      evaluatePortfolioReview(
        {
          ...input,
          decisionDocuments: input.decisionDocuments.filter(
            (row) => row.evaluationRunId !== input.portfolio.choices[0]!.evaluationRunId,
          ),
        },
        hasher,
      ),
    ).rejects.toThrow()
    const changed = input.decisionDocuments.map((row, index) =>
      index !== 0 ? row : { ...row, document: { ...row.document, resultHash: '0'.repeat(64) } },
    )
    await expect(
      evaluatePortfolioReview({ ...input, decisionDocuments: changed }, hasher),
    ).rejects.toThrow()
    await expect(
      evaluatePortfolioReview(
        { ...input, portfolio: { ...input.portfolio, organizationId: uid(9999) } },
        hasher,
      ),
    ).rejects.toThrow()
    await expect(
      evaluatePortfolioReview(
        { ...input, portfolio: { ...input.portfolio, dataMode: 'customer' } },
        hasher,
      ),
    ).rejects.toThrow()
  })
  it('고정 문서가 편집 입력의 이후 변경에 따라 바뀌지 않는다', async () => {
    const input = await fixedInput()
    const mutablePeriod = { ...input.portfolio.period }
    const document = await evaluatePortfolioReview(
      { ...input, portfolio: { ...input.portfolio, period: mutablePeriod } },
      new Sha256Hasher(),
    )
    const stored = JSON.stringify(document)
    mutablePeriod.start = '2026-09-02T00:00:00Z'
    expect(JSON.stringify(document)).toBe(stored)
  })
})
