import { describe, expect, it } from 'vitest'
import { unknownCost, calculatedCost } from '@/domain/value-objects/cost-value'
import { evaluatePortfolio } from '@/domain/enterprise/portfolio-evaluation'
import {
  summarizeResourceUsage,
  assertResourceDependencies,
  type ResourcePoolRevision,
  type ResourceUsageRevision,
} from '@/domain/enterprise/resource-pool'
import { allocateResourceCost } from '@/domain/enterprise/resource-allocation'
import {
  linkReservedBudget,
  summarizeBudgetCommitments,
  splitReservedBudget,
} from '@/domain/enterprise/budget-commitment-link'
import { assertPortfolioAuthorization } from '@/domain/enterprise/portfolio-authorization'
import {
  uid,
  metadata,
  decisionScope,
  decisionPeriod,
  won,
  portfolioFixture,
  portfolioAlternatives,
  authorization,
  reservation,
} from './portfolio-fixtures'

const run = (portfolio = portfolioFixture([0]), alternatives = portfolioAlternatives) =>
  evaluatePortfolio({ portfolio, alternatives, resources: [], usages: [] })
describe('포트폴리오 범위·부분합·시간·예산 경계', () => {
  it('일반자원 상호참조는 허용하고 실행선행 순환만 거부한다', () => {
    const references = [
      {
        ...decisionScope,
        fromRevisionId: uid(701),
        toRevisionId: uid(702),
        kind: 'reference' as const,
      },
      {
        ...decisionScope,
        fromRevisionId: uid(702),
        toRevisionId: uid(701),
        kind: 'reference' as const,
      },
    ]
    expect(() => assertResourceDependencies(decisionScope, references)).not.toThrow()
    expect(() =>
      assertResourceDependencies(
        decisionScope,
        references.map((edge) => ({ ...edge, kind: 'execution_prerequisite' })),
      ),
    ).toThrow()
  })
  it.each(['0', '-1', '1e2', '1.0000000000001'])('규모%s를 허용하지 않는다', (scale) => {
    const portfolio = portfolioFixture([0])
    expect(() =>
      run({
        ...portfolio,
        choices: portfolio.choices.map((choice, index) =>
          index === 0 ? { ...choice, scale } : choice,
        ),
      }),
    ).toThrow()
  })
  it('상호배타 후보와 같은 안건의 두 대안은 함께 선택하지 못한다', () => {
    const portfolio = portfolioFixture([0, 2, 3])
    expect(() =>
      run({
        ...portfolio,
        choices: portfolio.choices.map((choice, index) =>
          index === 0 || index === 2 ? { ...choice, exclusiveGroupId: 'replace-or-keep' } : choice,
        ),
      }),
    ).toThrow()
    expect(() =>
      run({
        ...portfolio,
        choices: portfolio.choices.map((choice, index) =>
          index === 2
            ? { ...choice, caseRevisionId: portfolio.choices[0]!.caseRevisionId }
            : choice,
        ),
      }),
    ).toThrow()
  })
  it('필수 후보 누락·선행 가용시점 미입수·늦은 가용시점을 서로 구분한다', () => {
    const portfolio = portfolioFixture([0])
    const required = run({
      ...portfolio,
      choices: portfolio.choices.map((choice, index) =>
        index === 1 ? { ...choice, required: true } : choice,
      ),
    })
    expect(required.constraints).toContainEqual({
      id: uid(301),
      status: 'violated',
      reasonCode: 'REQUIRED_CHOICE_MISSING',
    })
    const selected = portfolioFixture([1, 3])
    const unknown = run({
      ...selected,
      choices: selected.choices.map((choice, index) =>
        index === 3 ? { ...choice, readyAt: null } : choice,
      ),
    })
    expect(
      unknown.constraints.some((row) => row.reasonCode === 'DEPENDENCY_READY_TIME_UNCONFIRMED'),
    ).toBe(true)
    const late = run({
      ...selected,
      choices: selected.choices.map((choice, index) =>
        index === 3 ? { ...choice, readyAt: '2026-09-02T00:00:00Z' } : choice,
      ),
    })
    expect(late.constraints.some((row) => row.reasonCode === 'DEPENDENCY_NOT_READY')).toBe(true)
  })
  it('다른 조직·mode·통화·안건의 대안은 같은 조합에 합치지 못한다', () => {
    for (const changed of [
      { organizationId: uid(9999) },
      { dataMode: 'customer' as const },
      { currency: 'USD' },
      { caseRevisionId: uid(9999) },
    ])
      expect(() =>
        run(
          portfolioFixture([0]),
          portfolioAlternatives.map((alternative, index) =>
            index === 0 ? { ...alternative, ...changed } : alternative,
          ),
        ),
      ).toThrow()
  })
  it('직접비는 별도 표시하되 전체TCA 예산을 충족시켰다고 표시하지 않는다', () => {
    const alternatives = portfolioAlternatives.map((alternative, index) =>
      index === 0 ? { ...alternative, costCoverage: 'direct_only' as const } : alternative,
    )
    const source = run(portfolioFixture([0]), alternatives)
    expect(source.costScope).toBe('direct_only')
    expect(source.constraints.find((row) => row.id === uid(510))?.status).toBe('unknown')
    const portfolio = portfolioFixture([0])
    const explicit = run(
      {
        ...portfolio,
        constraints: portfolio.constraints.map((row) =>
          row.kind === 'cash' ? { ...row, costScope: 'direct_only' as const } : row,
        ),
      },
      alternatives,
    )
    expect(explicit.constraints.find((row) => row.id === uid(510))?.status).toBe('feasible')
  })
  it('알려진 원가 일부100만과 공유풀300만을 unknown.knownPartial400만으로 보존한다', () => {
    const alternatives = portfolioAlternatives.map((alternative, index) =>
      index !== 1
        ? alternative
        : {
            ...alternative,
            components: alternative.components.map((component, index) =>
              index !== 0
                ? component
                : {
                    ...component,
                    costLines: component.costLines.map((line) =>
                      line.recognitionBasis === 'cash'
                        ? { ...line, cost: unknownCost('TAX_UNCONFIRMED', ['tax'], won('1000000')) }
                        : line,
                    ),
                  },
            ),
          },
    )
    const result = run(portfolioFixture([1, 3]), alternatives)
    expect(result.costs.cash.status).toBe('unknown')
    if (result.costs.cash.status === 'unknown')
      expect(result.costs.cash.knownPartial?.amount.toString()).toBe('4000000')
    expect(result.constraints.find((row) => row.id === uid(510))?.status).toBe('unknown')
  })
  it('조합을 가로질러 포함 부모·자식의 동시 원가를 거부한다', () => {
    const parent = portfolioAlternatives[3]!.components[0]!.costLines[0]!.economicEventId
    const alternatives = portfolioAlternatives.map((alternative, index) =>
      index !== 0
        ? alternative
        : {
            ...alternative,
            components: alternative.components.map((component) => ({
              ...component,
              costLines: component.costLines.map((line) => ({
                ...line,
                includedInEconomicEventId: parent,
              })),
            })),
          },
    )
    expect(() => run(portfolioFixture([0, 3]), alternatives)).toThrow()
  })
  it('빈 선택은 명시적0이고 다른 모집단·완료단위의 결과는 합산하지 않는다', () => {
    const empty = run(portfolioFixture([]))
    expect(empty.costs.cash).toEqual(calculatedCost(won('0')))
    expect(empty.outcomes).toEqual([])
    const alternatives = portfolioAlternatives.map((alternative, index) =>
      alternative.outcome.status !== 'calculated'
        ? alternative
        : {
            ...alternative,
            outcome: {
              ...alternative.outcome,
              quantity: {
                ...alternative.outcome.quantity,
                populationId: `cohort-${index}`,
                unit: index === 0 ? ('item' as const) : ('request' as const),
              },
            },
          },
    )
    const result = run(portfolioFixture([0, 2, 3]), alternatives)
    expect(result.outcomes).toHaveLength(3)
    expect(result.claimEligibility.organizationUnitCost).toBe(false)
    expect('successTotal' in result).toBe(false)
    expect('benefitTotal' in result).toBe(false)
  })
  it('월별 분해가 없는 연간 금액을 월별 한도와 자동 비교하지 않는다', () => {
    const year = { ...decisionPeriod, start: '2026-01-01T00:00:00Z', end: '2027-01-01T00:00:00Z' }
    const alternatives = portfolioAlternatives.map((alternative) => ({
      ...alternative,
      period: year,
      outcome:
        alternative.outcome.status === 'calculated'
          ? { ...alternative.outcome, quantity: { ...alternative.outcome.quantity, period: year } }
          : alternative.outcome,
      components: alternative.components.map((component) => ({
        ...component,
        period: year,
        costLines: component.costLines.map((line) => ({ ...line, period: year })),
      })),
    }))
    const portfolio = portfolioFixture([0])
    const result = run(
      {
        ...portfolio,
        period: year,
        choices: portfolio.choices.map((choice) => ({
          ...choice,
          startsAt: year.start,
          readyAt: year.start,
        })),
      },
      alternatives,
    )
    expect(result.constraints.find((row) => row.id === uid(510))?.status).toBe('unknown')
  })
  it('고정 배부 비율초과·음수가중치·중복대상·통화 최소단위 불일치를 거부한다', () => {
    for (const weights of [
      ['0.7', '0.4'],
      ['-0.1', '1'],
    ])
      expect(() =>
        allocateResourceCost(
          won('100'),
          weights.map((weight, index) => ({ id: uid(index + 1), weight })),
          { kind: 'fixed_ratio', minorUnit: '1' },
        ),
      ).toThrow()
    expect(() =>
      allocateResourceCost(
        won('100'),
        [
          { id: uid(1), weight: '1' },
          { id: uid(1), weight: '1' },
        ],
        { kind: 'weighted', minorUnit: '1' },
      ),
    ).toThrow()
    expect(() =>
      allocateResourceCost(won('1.1'), [{ id: uid(1), weight: '1' }], {
        kind: 'weighted',
        minorUnit: '1',
      }),
    ).toThrow()
  })
  it('지급 취소와 연결 해제는 별개이며 현재 승인·통화·기간·withdrawn예산을 검증한다', () => {
    const baseline = {
      ...decisionScope,
      id: uid(605),
      projectId: uid(606),
      status: 'approved' as const,
      amount: won('4000000'),
      period: decisionPeriod,
      budgetBasis: 'cash' as const,
    }
    expect(() =>
      linkReservedBudget(authorization, { ...reservation, status: 'released' }, uid(607), baseline),
    ).toThrow()
    expect(() =>
      linkReservedBudget(authorization, reservation, uid(607), {
        ...baseline,
        status: 'withdrawn',
      }),
    ).toThrow()
    expect(() =>
      summarizeBudgetCommitments({ ...authorization, id: uid(9999) }, [reservation], []),
    ).toThrow()
    expect(() =>
      summarizeBudgetCommitments(
        authorization,
        [{ ...reservation, period: { ...decisionPeriod, end: '2026-11-01T00:00:00Z' } }],
        [],
      ),
    ).toThrow()
    expect(() =>
      assertPortfolioAuthorization(
        { ...authorization, fingerprint: '0'.repeat(64) },
        authorization,
      ),
    ).toThrow()
    const released = summarizeBudgetCommitments(
      authorization,
      [{ ...reservation, status: 'released' }],
      [],
    )
    expect(released.limitUsed.amount.toString()).toBe('0')
    expect(released.remaining.amount.toString()).toBe('10000000')
  })
  it('수요80·예약20·실사용40을 더해140용량으로 만들지 않으며 다른분모를 거부한다', () => {
    const pool: ResourcePoolRevision = {
      ...metadata(701, 700),
      ...decisionScope,
      name: '관측 공유 풀',
      lifecycle: 'available',
      kind: 'gpu',
      period: decisionPeriod,
      unit: 'gpu_hour',
      populationId: 'pool-a',
      capacity: { value: '100', unit: 'gpu_hour', populationId: 'pool-a', period: decisionPeriod },
      currency: 'KRW',
      costLines: [],
    }
    const usage = (
      id: number,
      kind: ResourceUsageRevision['kind'],
      value: string,
    ): ResourceUsageRevision => ({
      ...metadata(id, id + 1000),
      ...decisionScope,
      poolRevisionId: pool.id,
      serviceRevisionId: uid(2),
      sourceUsageId: uid(id + 2000),
      kind,
      quantity: { value, unit: 'gpu_hour', populationId: 'pool-a', period: decisionPeriod },
    })
    const usages = [
      usage(703, 'demand', '80'),
      usage(704, 'reservation', '20'),
      usage(705, 'actual', '40'),
    ]
    const result = summarizeResourceUsage(pool, usages)
    expect(result.demand?.toString()).toBe('80')
    expect(result.reservation?.toString()).toBe('20')
    expect(result.actual?.toString()).toBe('40')
    expect(result.utilization?.toString()).toBe('0.4')
    expect(result.capacityStatus).toBe('feasible')
    expect(result.technicalSloValidated).toBe(false)
    expect(() =>
      summarizeResourceUsage(pool, [
        { ...usages[0]!, quantity: { ...usages[0]!.quantity, populationId: 'other-pool' } },
      ]),
    ).toThrow()
    expect(() =>
      summarizeResourceUsage(pool, [
        {
          ...usages[0]!,
          quantity: {
            ...usages[0]!.quantity,
            period: { ...decisionPeriod, end: '2026-11-01T00:00:00Z' },
          },
        },
      ]),
    ).toThrow()
    expect(() => summarizeResourceUsage(pool, [{ ...usages[0]!, dataMode: 'customer' }])).toThrow()
  })
  it('400만 예약을300만연결과100만예약으로 명시분할하고 총액을 보존한다', () => {
    const baseline = {
      ...decisionScope,
      id: uid(605),
      projectId: uid(606),
      status: 'approved' as const,
      amount: won('3000000'),
      period: decisionPeriod,
      budgetBasis: 'cash' as const,
    }
    const parts = [
      { id: uid(610), allocationId: uid(611), amount: won('3000000'), baseline },
      { id: uid(612), allocationId: uid(613), amount: won('1000000'), baseline: null },
    ]
    const split = splitReservedBudget(authorization, reservation, parts)
    expect(split.next.map((link) => link.status)).toEqual(['linked', 'reserved'])
    expect(
      summarizeBudgetCommitments(
        authorization,
        [split.superseded, ...split.next],
        [],
      ).limitUsed.amount.toString(),
    ).toBe('4000000')
    expect(() =>
      splitReservedBudget(
        authorization,
        reservation,
        parts.map((part, index) => (index === 1 ? { ...part, amount: won('1000001') } : part)),
      ),
    ).toThrow()
    expect(() =>
      splitReservedBudget(
        authorization,
        reservation,
        parts.map((part, index) =>
          index === 1 ? { ...part, allocationId: parts[0]!.allocationId } : part,
        ),
      ),
    ).toThrow()
  })
})
