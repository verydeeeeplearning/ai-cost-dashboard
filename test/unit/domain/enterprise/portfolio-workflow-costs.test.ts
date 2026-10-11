import { describe, expect, it } from 'vitest'
import {
  evaluatePortfolio,
  type PortfolioWorkflowCostOverlay,
} from '@/domain/enterprise/portfolio-evaluation'
import { unknownCost } from '@/domain/value-objects/cost-value'
import {
  portfolioFixture,
  portfolioAlternatives,
  portfolioChoices,
  won,
  decisionPeriod,
  uid,
} from './portfolio-fixtures'

const overlay = (): PortfolioWorkflowCostOverlay => ({
  organizationId: portfolioFixture([0]).organizationId,
  dataMode: portfolioFixture([0]).dataMode,
  choiceId: portfolioChoices[0]!.id,
  alternativeRevisionId: portfolioChoices[0]!.alternativeRevisionId,
  alternativePayloadHash: portfolioAlternatives[0]!.payloadHash,
  evaluationRunId: portfolioChoices[0]!.evaluationRunId,
  evaluationFingerprint: portfolioChoices[0]!.evaluationFingerprint,
  inputManifestHash: 'b'.repeat(64),
  resultHash: 'c'.repeat(64),
  engineArtifactHash: 'd'.repeat(64),
  period: decisionPeriod,
  currency: 'KRW',
  recognitionBasis: 'period_cost',
  costScope: 'direct_only',
  cost: unknownCost('EMPLOYER_BURDEN_UNCONFIRMED', ['employerBurden'], won('7000000')),
  syntheticDependency: true,
  tcaInputs: [
    {
      alternativeRevisionId: portfolioChoices[0]!.alternativeRevisionId,
      runId: uid(991),
      fingerprint: 'a'.repeat(64),
      inputHash: 'b'.repeat(64),
      resultHash: 'c'.repeat(64),
      engineVersion: 'tca-1.0.0',
      engineArtifactHash: null,
      policyVersion: 'tca-recognition/1',
      boundaryRevisionId: uid(992),
      boundaryHash: 'd'.repeat(64),
      ledgerRevisionId: uid(993),
      ledgerHash: 'e'.repeat(64),
      economicEventIds: [uid(994)],
      includedInEconomicEventIds: [],
    },
  ],
})
describe('워크플로 실제 원가를 고정 투자조합에 적용', () => {
  it('component 400만원을 더하지 않고 공개 임금 부분 원가 700만원과 부담 미확인을 유지합니다', () => {
    const result = evaluatePortfolio({
      portfolio: portfolioFixture([0]),
      alternatives: portfolioAlternatives,
      resources: [],
      usages: [],
      workflowCostOverlays: [overlay()],
    })
    const cost = result.costs.period_cost
    expect(cost.status).toBe('unknown')
    if (cost.status !== 'unknown') throw new Error('부담 미확인이 유지되지 않았습니다.')
    expect(cost.knownPartial?.amount.toString()).toBe('7000000')
    expect(cost.missingFields).toContain('employerBurden')
    expect(result.costScope).toBe('direct_only')
    expect(result.costs.cash.status).toBe('unknown')
  })
  it.each(['2', '0.5'])('고정 TCA의 규모 %s는 재계산 없이 비례 곱하지 않습니다', (scale) => {
    const portfolio = portfolioFixture([0])
    expect(() =>
      evaluatePortfolio({
        portfolio: {
          ...portfolio,
          choices: portfolio.choices.map((choice) => ({ ...choice, scale })),
        },
        alternatives: portfolioAlternatives,
        resources: [],
        usages: [],
        workflowCostOverlays: [overlay()],
      }),
    ).toThrow('다시 계산')
  })
  it('고정 원천 기간을 옮기거나 다른 통화로 바꾸면 거부합니다', () => {
    const input = {
      portfolio: portfolioFixture([0]),
      alternatives: portfolioAlternatives,
      resources: [],
      usages: [],
    }
    expect(() =>
      evaluatePortfolio({
        ...input,
        workflowCostOverlays: [
          { ...overlay(), period: { ...decisionPeriod, end: '2030-01-01T00:00:00Z' } },
        ],
      }),
    ).toThrow()
    expect(() =>
      evaluatePortfolio({ ...input, workflowCostOverlays: [{ ...overlay(), currency: 'USD' }] }),
    ).toThrow()
  })
  it('실제 경제사건이 다른 선택의 component와 겹치면 총액이나 부분합을 만들어 중복 합산하지 않습니다', () => {
    const event = portfolioAlternatives[2]!.components[0]!.costLines[0]!.economicEventId
    const pin = {
      alternativeRevisionId: overlay().alternativeRevisionId,
      runId: uid(991),
      fingerprint: 'a'.repeat(64),
      inputHash: 'b'.repeat(64),
      resultHash: 'c'.repeat(64),
      engineVersion: 'tca-1.0.0',
      engineArtifactHash: null,
      policyVersion: 'tca-recognition/1',
      boundaryRevisionId: uid(992),
      boundaryHash: 'd'.repeat(64),
      ledgerRevisionId: uid(993),
      ledgerHash: 'e'.repeat(64),
      economicEventIds: [event],
      includedInEconomicEventIds: [],
    }
    const result = evaluatePortfolio({
      portfolio: portfolioFixture([0, 2, 3]),
      alternatives: portfolioAlternatives,
      resources: [],
      usages: [],
      workflowCostOverlays: [{ ...overlay(), tcaInputs: [pin] }],
    })
    expect(result.costs.period_cost).toMatchObject({
      status: 'unknown',
      reasonCode: 'ECONOMIC_EVENT_OVERLAP_UNCONFIRMED',
    })
    expect('knownPartial' in result.costs.period_cost).toBe(false)
  })
  it('legacy component의 기존 규모 계산은 유지합니다', () => {
    const portfolio = portfolioFixture([0])
    const result = evaluatePortfolio({
      portfolio: {
        ...portfolio,
        choices: portfolio.choices.map((choice) => ({ ...choice, scale: '2' })),
      },
      alternatives: portfolioAlternatives,
      resources: [],
      usages: [],
    })
    expect(result.costs.period_cost.status).toBe('calculated')
    if (result.costs.period_cost.status === 'calculated')
      expect(result.costs.period_cost.value.amount.toString()).toBe('8000000')
  })
  it('TCA pin 없는 확인 부분합은 유지하지 않습니다', () => {
    const result = evaluatePortfolio({
      portfolio: portfolioFixture([0]),
      alternatives: portfolioAlternatives,
      resources: [],
      usages: [],
      workflowCostOverlays: [{ ...overlay(), tcaInputs: [] }],
    })
    expect(result.costs.period_cost).toMatchObject({ status: 'unknown' })
    expect('knownPartial' in result.costs.period_cost).toBe(false)
  })
  it.each(['overlay_parent', 'overlay_child'] as const)(
    '포함 부모·자식 %s와 다른 원천은 ID가 달라도 중복 합산하지 않습니다',
    (direction) => {
      const input = {
        portfolio: portfolioFixture([0, 2, 3]),
        alternatives: portfolioAlternatives,
        resources: [],
        usages: [],
      }
      const raw = portfolioAlternatives[2]!.components[0]!.costLines[0]!
      const parentId = uid(998)
      const own = overlay()
      const changed =
        direction === 'overlay_parent'
          ? {
              ...own,
              tcaInputs: own.tcaInputs.map((pin) => ({ ...pin, economicEventIds: [parentId] })),
            }
          : {
              ...own,
              tcaInputs: own.tcaInputs.map((pin) => ({
                ...pin,
                includedInEconomicEventIds: [raw.economicEventId],
              })),
            }
      const alternatives =
        direction === 'overlay_parent'
          ? portfolioAlternatives.map((alternative, index) =>
              index !== 2
                ? alternative
                : {
                    ...alternative,
                    components: alternative.components.map((component, slot) =>
                      slot
                        ? component
                        : {
                            ...component,
                            costLines: component.costLines.map((line, row) =>
                              row ? line : { ...line, includedInEconomicEventId: parentId },
                            ),
                          },
                    ),
                  },
            )
          : portfolioAlternatives
      const result = evaluatePortfolio({ ...input, alternatives, workflowCostOverlays: [changed] })
      expect(result.costs.period_cost).toMatchObject({
        status: 'unknown',
        reasonCode: 'ECONOMIC_EVENT_OVERLAP_UNCONFIRMED',
      })
      expect('knownPartial' in result.costs.period_cost).toBe(false)
    },
  )
  it('선택·평가 UUID 대소문자가 달라도 원가 overlay가 빠지지 않습니다', () => {
    const choiceId = 'abcdef01-0000-4000-8000-000000000123'
    const evaluationRunId = 'abcdef02-0000-4000-8000-000000000123'
    const portfolio = portfolioFixture([0])
    const result = evaluatePortfolio({
      portfolio: {
        ...portfolio,
        selectedChoiceIds: [choiceId.toUpperCase()],
        choices: portfolio.choices.map((choice, index) =>
          index
            ? choice
            : { ...choice, id: choiceId, evaluationRunId: evaluationRunId.toUpperCase() },
        ),
      },
      alternatives: portfolioAlternatives,
      resources: [],
      usages: [],
      workflowCostOverlays: [{ ...overlay(), choiceId, evaluationRunId }],
    })
    expect(result.costs.period_cost.status).toBe('unknown')
    if (result.costs.period_cost.status === 'unknown')
      expect(result.costs.period_cost.knownPartial?.amount.toString()).toBe('7000000')
  })
})
