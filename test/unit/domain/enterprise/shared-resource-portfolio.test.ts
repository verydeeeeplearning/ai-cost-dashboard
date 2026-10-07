import { describe, expect, it } from 'vitest'
import { Decimal } from '@/domain/value-objects/decimal'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { allocateResourceCost } from '@/domain/enterprise/resource-allocation'
import {
  summarizeResourceUsage,
  organizationCostAfterRemoval,
  type ResourcePoolRevision,
  type ResourceUsageRevision,
} from '@/domain/enterprise/resource-pool'
import { evaluatePortfolio } from '@/domain/enterprise/portfolio-evaluation'
import {
  summarizeBudgetCommitments,
  linkReservedBudget,
} from '@/domain/enterprise/budget-commitment-link'
import {
  uid,
  metadata,
  decisionScope,
  decisionPeriod,
  won,
  portfolioAlternatives,
  portfolioFixture,
  authorization,
  reservation,
} from './portfolio-fixtures'

describe('공유 자원·고정 조합·배정의 보존식', () => {
  it('300만원의60/30/미배분10을 보존하고100원동률은34/33/33으로 배부한다', () => {
    const allocation = allocateResourceCost(
      won('3000000'),
      [
        { id: uid(1), weight: '0.6' },
        { id: uid(2), weight: '0.3' },
      ],
      { kind: 'fixed_ratio', minorUnit: '1' },
    )
    expect(allocation.allocations.map((row) => row.amount.amount.toString())).toEqual([
      '1800000',
      '900000',
    ])
    expect(allocation.unallocated.amount.toString()).toBe('300000')
    const thirds = allocateResourceCost(
      won('100'),
      [3, 2, 1].map((id) => ({ id: uid(id), weight: '1' })),
      { kind: 'weighted', minorUnit: '1' },
    )
    expect(thirds.allocations.map((row) => row.amount.amount.toString())).toEqual([
      '34',
      '33',
      '33',
    ])
    const zero = allocateResourceCost(won('100'), [{ id: uid(1), weight: '0' }], {
      kind: 'weighted',
      minorUnit: '1',
    })
    expect(zero.unallocated.amount.toString()).toBe('100')
  })
  it('BCS는1100만원/150시간이고ACS는1000만원/130시간이나 품질미확인이면unknown이다', () => {
    const evaluate = (selected: readonly number[]) =>
      evaluatePortfolio({
        portfolio: portfolioFixture(selected),
        alternatives: portfolioAlternatives,
        resources: [],
        usages: [],
      })
    const bcs = evaluate([1, 2, 3]),
      acs = evaluate([0, 2, 3])
    if (bcs.costs.cash.status !== 'calculated' || acs.costs.cash.status !== 'calculated')
      throw new Error('합성 조합 금액이 필요하다.')
    expect(bcs.costs.cash.value.amount.toString()).toBe('11000000')
    expect(bcs.humanMinutesByRole.engineer?.dividedBy(Decimal.fromInteger(60)).toString()).toBe(
      '150',
    )
    expect(bcs.status).toBe('violated')
    expect(acs.costs.cash.value.amount.toString()).toBe('10000000')
    expect(acs.humanMinutesByRole.engineer?.dividedBy(Decimal.fromInteger(60)).toString()).toBe(
      '130',
    )
    expect(acs.status).toBe('unknown')
    expect(acs.claimEligibility.organizationUnitCost).toBe(false)
    expect(acs.outcomes).toHaveLength(3)
    const missing = evaluate([1])
    expect(missing.missingDependencyChoiceIds).toEqual([uid(303)])
    expect(missing.status).toBe('violated')
    expect(portfolioFixture([1]).selectedChoiceIds).toEqual([uid(301)])
  })
  it('선택순서만 바뀌면 같은결과이고 원천의 다른금액·배타선택·선행순환은 거부한다', () => {
    const fixture = portfolioFixture([1, 2, 3])
    const first = evaluatePortfolio({
      portfolio: fixture,
      alternatives: portfolioAlternatives,
      resources: [],
      usages: [],
    })
    const reordered = evaluatePortfolio({
      portfolio: {
        ...fixture,
        selectedChoiceIds: fixture.selectedChoiceIds.toReversed(),
        choices: fixture.choices.toReversed(),
      },
      alternatives: portfolioAlternatives.toReversed(),
      resources: [],
      usages: [],
    })
    expect(JSON.stringify(reordered)).toBe(JSON.stringify(first))
    const changed = portfolioAlternatives.map((alternative, index) =>
      index !== 2
        ? alternative
        : {
            ...alternative,
            components: alternative.components.map((component, index) =>
              index === 0
                ? component
                : {
                    ...component,
                    costLines: component.costLines.map((line) => ({
                      ...line,
                      cost: calculatedCost(won('3000001')),
                    })),
                  },
            ),
          },
    )
    expect(() =>
      evaluatePortfolio({ portfolio: fixture, alternatives: changed, resources: [], usages: [] }),
    ).toThrow()
    expect(() =>
      evaluatePortfolio({
        portfolio: {
          ...fixture,
          choices: fixture.choices.map((choice, index) =>
            index === 2
              ? { ...choice, caseRevisionId: fixture.choices[1]!.caseRevisionId }
              : choice,
          ),
        },
        alternatives: portfolioAlternatives,
        resources: [],
        usages: [],
      }),
    ).toThrow()
    expect(() =>
      evaluatePortfolio({
        portfolio: {
          ...fixture,
          choices: fixture.choices.map((choice, index) =>
            index === 3 ? { ...choice, dependsOnChoiceIds: [uid(301)] } : choice,
          ),
        },
        alternatives: portfolioAlternatives,
        resources: [],
        usages: [],
      }),
    ).toThrow()
  })
  it('계획 용량은 가용 재고가 아니고 실사용 미입수를 이용률0으로 만들지 않는다', () => {
    const pool: ResourcePoolRevision = {
      ...metadata(701, 700),
      ...decisionScope,
      name: 'GPU 계획',
      lifecycle: 'planned',
      kind: 'gpu',
      period: decisionPeriod,
      unit: 'gpu_hour',
      populationId: 'pool-a',
      capacity: { value: '100', unit: 'gpu_hour', populationId: 'pool-a', period: decisionPeriod },
      currency: 'KRW',
      costLines: [],
    }
    const demand: ResourceUsageRevision = {
      ...metadata(703, 702),
      ...decisionScope,
      poolRevisionId: pool.id,
      serviceRevisionId: uid(2),
      sourceUsageId: uid(704),
      kind: 'demand',
      quantity: { value: '80', unit: 'gpu_hour', populationId: 'pool-a', period: decisionPeriod },
    }
    const summary = summarizeResourceUsage(pool, [demand])
    expect(summary.capacityStatus).toBe('unknown')
    expect(summary.utilization).toBeNull()
    expect(summary.reservation).toBeNull()
    expect(summary.technicalSloValidated).toBe(false)
    expect(() => summarizeResourceUsage(pool, [demand, { ...demand, id: uid(705) }])).toThrow()
    expect(() =>
      summarizeResourceUsage(pool, [
        { ...demand, quantity: { ...demand.quantity, unit: 'token' } },
      ]),
    ).toThrow()
  })
  it('공유비를 남겨조직900만→700만·회피200만을 계산한다', () => {
    const result = organizationCostAfterRemoval(
      decisionScope,
      'KRW',
      [
        { ...decisionScope, id: uid(901), cost: won('4000000'), removed: false, removable: true },
        { ...decisionScope, id: uid(902), cost: won('2000000'), removed: true, removable: true },
      ],
      [{ ...decisionScope, id: uid(903), cost: won('3000000') }],
    )
    expect(result.before.amount.toString()).toBe('9000000')
    if (result.after.status !== 'calculated' || result.avoided.status !== 'calculated')
      throw new Error('산정 금액이 필요하다.')
    expect(result.after.value.amount.toString()).toBe('7000000')
    expect(result.avoided.value.amount.toString()).toBe('2000000')
  })
  it('1000만승인→400만예약→400만연결→100만지급은사용400만·잔여600만이다', () => {
    const baseline = {
      ...decisionScope,
      id: uid(605),
      projectId: uid(606),
      status: 'approved' as const,
      amount: won('4000000'),
      period: decisionPeriod,
      budgetBasis: 'cash' as const,
    }
    const linked = linkReservedBudget(authorization, reservation, uid(607), baseline)
    const payment = {
      allocationId: reservation.allocationId,
      event: {
        ...decisionScope,
        id: 'paid-one',
        at: decisionPeriod.start,
        amount: won('-1000000'),
        kind: 'payment' as const,
        paymentStatus: 'paid' as const,
        confidence: 'hypothesis' as const,
        originRevision: { entityId: uid(606), revisionId: uid(605) },
        evidence: [
          {
            scope: 'public' as const,
            dataType: 'synthetic_fixture' as const,
            revisionId: 'payment-v1',
            applicabilityRevisionId: 'budget-v1',
          },
        ],
      },
    }
    const result = summarizeBudgetCommitments(
      authorization,
      [linked.superseded, linked.next],
      [payment],
    )
    expect(result.limitUsed.amount.toString()).toBe('4000000')
    expect(result.cashPaid.amount.toString()).toBe('1000000')
    expect(result.remaining.amount.toString()).toBe('6000000')
    expect(reservation.status).toBe('reserved')
    expect(() =>
      summarizeBudgetCommitments(authorization, [reservation, linked.next], [payment]),
    ).toThrow()
    expect(() =>
      summarizeBudgetCommitments(authorization, [{ ...reservation, amount: won('11000000') }], []),
    ).toThrow()
    expect(() =>
      linkReservedBudget(authorization, reservation, uid(607), {
        ...baseline,
        status: 'superseded',
      }),
    ).toThrow()
  })
  it('원천비용 제거의 미확인 부분을 확인된 잔액으로 승격하지 않고 범위혼합을 거부한다', () => {
    const direct = [
      { ...decisionScope, id: uid(901), cost: won('4000000'), removed: false, removable: true },
      { ...decisionScope, id: uid(902), cost: won('2000000'), removed: true, removable: null },
    ]
    const shared = [{ ...decisionScope, id: uid(903), cost: won('3000000') }]
    const result = organizationCostAfterRemoval(decisionScope, 'KRW', direct, shared)
    expect(result.after.status).toBe('unknown')
    if (result.after.status === 'unknown')
      expect(result.after.knownPartial?.amount.toString()).toBe('7000000')
    expect(() =>
      organizationCostAfterRemoval(decisionScope, 'KRW', direct, [
        { ...shared[0]!, organizationId: uid(999) },
      ]),
    ).toThrow()
  })
  it('원가범위가미확인인 알려진행합계를 전체금액과예산충족으로 승격하지 않는다', () => {
    const alternatives = portfolioAlternatives.map((alternative, index) =>
      index === 0 ? { ...alternative, costCoverage: 'unknown' as const } : alternative,
    )
    const result = evaluatePortfolio({
      portfolio: portfolioFixture([0]),
      alternatives,
      resources: [],
      usages: [],
    })
    expect(result.costs.cash.status).toBe('unknown')
    if (result.costs.cash.status === 'unknown')
      expect(result.costs.cash.knownPartial?.amount.toString()).toBe('4000000')
    expect(result.constraints.find((row) => row.id === uid(510))?.status).toBe('unknown')
  })
  it('포함여부미확인의금액은 알려진부분합에서 제외하고 confirmed하위부분만 보존한다', () => {
    const alternatives = portfolioAlternatives.map((alternative, index) =>
      index !== 0
        ? alternative
        : {
            ...alternative,
            components: alternative.components.map((component) => ({
              ...component,
              costLines: component.costLines.map((line) =>
                line.recognitionBasis === 'cash'
                  ? { ...line, inclusion: 'unknown' as const }
                  : line,
              ),
            })),
          },
    )
    const result = evaluatePortfolio({
      portfolio: portfolioFixture([0]),
      alternatives,
      resources: [],
      usages: [],
    })
    expect(result.costs.cash.status).toBe('unknown')
    if (result.costs.cash.status === 'unknown')
      expect(result.costs.cash.knownPartial).toBeUndefined()
  })
  it('같은 승인 예산을 다른 allocation에서 두 번 현재 연결할 수 없다', () => {
    const baseline = {
      ...decisionScope,
      id: uid(605),
      projectId: uid(606),
      status: 'approved' as const,
      amount: won('4000000'),
      period: decisionPeriod,
      budgetBasis: 'cash' as const,
    }
    const linked = linkReservedBudget(authorization, reservation, uid(607), baseline).next
    expect(() =>
      summarizeBudgetCommitments(
        authorization,
        [linked, { ...linked, id: uid(608), allocationId: uid(609), supersedesLinkId: null }],
        [],
      ),
    ).toThrow()
  })
  it('포함된 기존공유풀 비용은 대안에 복제하지 않아도 한 번 조직합계에 남긴다', () => {
    const pool: ResourcePoolRevision = {
      ...metadata(701, 700),
      ...decisionScope,
      name: '기존 지원 풀',
      lifecycle: 'available',
      kind: 'support',
      period: decisionPeriod,
      unit: 'person_minute',
      populationId: 'support-team',
      capacity: null,
      currency: 'KRW',
      costLines: portfolioAlternatives[3]!.components[0]!.costLines,
    }
    const portfolio = { ...portfolioFixture([0]), resourcePoolRevisionIds: [pool.id] }
    const result = evaluatePortfolio({
      portfolio,
      alternatives: portfolioAlternatives,
      resources: [pool],
      usages: [],
    })
    if (result.costs.cash.status !== 'calculated') throw new Error('원천 금액이 필요하다.')
    expect(result.costs.cash.value.amount.toString()).toBe('7000000')
  })
})
