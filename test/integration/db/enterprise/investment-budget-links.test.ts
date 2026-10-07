import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleEnterprisePortfolioRepository } from '@/infrastructure/db/repositories/enterprise-portfolio-repository'
import { DrizzleEnterpriseBudgetLinkRepository } from '@/infrastructure/db/repositories/enterprise-budget-link-repository'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import {
  computeInvestmentRevisionHash,
  investmentDigest,
  investmentJson,
} from '@/infrastructure/persistence/enterprise-investment-schema'
import { createBudgetApiRoutes } from '@/infrastructure/http/routes/budget-api'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  summarizeBudgetCommitments,
  linkReservedBudget,
  splitReservedBudget,
  type BudgetCommitmentLink,
} from '@/domain/enterprise/budget-commitment-link'
import type { PortfolioAuthorizationRecord } from '@/domain/enterprise/portfolio-authorization'
import { createInvestmentFixture } from '../../../support/enterprise-investments'
import { callRoute } from '../../../support/http'
import { USER_ID } from '../../../support/platform-db'
import { DrizzleEnterpriseCommercialContractRepository } from '@/infrastructure/db/repositories/enterprise-commercial-contract-repository'

describe('투자 승인·구형 예산 매핑·배정 DB', () => {
  let fixture: Awaited<ReturnType<typeof createInvestmentFixture>>,
    authorization: PortfolioAuthorizationRecord
  beforeEach(async () => {
    fixture = await createInvestmentFixture('USD', 'demo')
    await fixture.database.db.transaction(async (tx) => {
      const repository = new DrizzleEnterprisePortfolioRepository(
        tx as unknown as PlatformDatabase,
        true,
      )
      await repository.insert(fixture.identity)
      await repository.saveRevision(fixture.scope, {
        revision: fixture.portfolio,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      const evaluation = {
        ...fixture.scope,
        id: randomUUID(),
        portfolioRevisionId: fixture.portfolio.id,
        createdAt: fixture.time,
        createdBy: USER_ID,
        document: fixture.document,
      }
      await repository.insertEvaluation(evaluation)
      authorization = {
        ...fixture.scope,
        id: randomUUID(),
        portfolioRevisionId: fixture.portfolio.id,
        evaluationRunId: evaluation.id,
        fingerprint: fixture.document.fingerprint,
        period: fixture.period,
        budgetBasis: 'period_cost',
        limit: Money.of(Decimal.parse('1000000000'), 'USD'),
        reason: '독립 투자 한도',
        conditions: [],
        approvedAt: fixture.time,
        approvedBy: USER_ID,
        supersedesAuthorizationId: null,
      }
      await repository.insertAuthorization(authorization, { expectedCurrentAuthorizationId: null })
    })
  })
  afterEach(async () => fixture?.database.close())
  const write = <T>(work: (repository: DrizzleEnterpriseBudgetLinkRepository) => Promise<T>) =>
    fixture.database.db.transaction((tx) =>
      work(new DrizzleEnterpriseBudgetLinkRepository(tx as unknown as PlatformDatabase, true)),
    )
  const reserved = (amount = '4000000'): BudgetCommitmentLink => ({
    ...fixture.scope,
    id: randomUUID(),
    allocationId: randomUUID(),
    authorizationId: authorization.id,
    portfolioRevisionId: fixture.portfolio.id,
    amount: Money.of(Decimal.parse(amount), 'USD'),
    period: fixture.period,
    budgetBasis: 'period_cost',
    status: 'reserved',
    baseline: null,
    supersedesLinkId: null,
  })
  async function reserve(link = reserved()) {
    expect(
      await write((repo) =>
        repo.replaceCurrentLink(fixture.scope, {
          expectedAuthorizationId: authorization.id,
          expectedCurrentLinkId: null,
          next: link,
          superseded: null,
        }),
      ),
    ).toBe(true)
    return link
  }
  it('예약 분할의 합계를 보존하며 과거 사건은 수정하지 않는다', async () => {
    const current = await reserve()
    const split = splitReservedBudget(authorization, current, [
      {
        id: randomUUID(),
        allocationId: randomUUID(),
        amount: Money.of(Decimal.parse('1000000'), 'USD'),
        baseline: null,
      },
      {
        id: randomUUID(),
        allocationId: randomUUID(),
        amount: Money.of(Decimal.parse('3000000'), 'USD'),
        baseline: null,
      },
    ])
    expect(
      await write((repo) =>
        repo.splitCurrentAllocation(fixture.scope, {
          expectedAuthorizationId: authorization.id,
          expectedCurrentLinkId: current.id,
          ...split,
        }),
      ),
    ).toBe(true)
    const repository = new DrizzleEnterpriseBudgetLinkRepository(fixture.database.db)
    const links = await repository.listAuthorizationLinks(fixture.scope, authorization.id)
    expect(summarizeBudgetCommitments(authorization, links, []).limitUsed.amount.toString()).toBe(
      '4000000',
    )
    await expect(
      fixture.database.client.query('delete from enterprise_budget_links'),
    ).rejects.toThrow()
    await expect(
      write((repo) =>
        repo.replaceCurrentLink(fixture.scope, {
          expectedAuthorizationId: authorization.id,
          expectedCurrentLinkId: null,
          next: { ...current, id: randomUUID() },
          superseded: null,
        }),
      ),
    ).rejects.toMatchObject({ code: 'STALE_REVISION' })
  })
  it('명시 매핑 없는 구형 승인은 거부하고 정확한 원본 해시·금액만 연결한다', async () => {
    const project = await fixture.project(),
      scenario = await fixture.scenario(project.id),
      routes = createBudgetApiRoutes(fixture.deps)
    const response = await callRoute(
      routes.F2,
      fixture.request(`/api/projects/${project.id}/budget-baselines`, 'POST', {
        runId: scenario.run.id,
        reason: '원본 예산 승인',
        expectedCurrentBaselineId: null,
      }),
      { projectId: project.id },
    )
    expect(response.status).toBe(201)
    const baseline = (
      response.body as {
        baseline: {
          id: string
          snapshot: { periods: { periodId: string; amount: string }[]; calculationCurrency: string }
        }
      }
    ).baseline
    const before = (
      await fixture.database.client.query<{ snapshot: unknown }>(
        'select snapshot from budget_baselines where id=$1',
        [baseline.id],
      )
    ).rows[0]!.snapshot
    const repository = new DrizzleEnterpriseBudgetLinkRepository(fixture.database.db)
    await expect(
      repository.readFixedApprovedBaseline(fixture.scope, baseline.id),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_SCHEMA_VERSION' })
    const identity = { ...fixture.identity, id: randomUUID() },
      value = {
        ...fixture.scope,
        id: randomUUID(),
        entityId: identity.id,
        revisionNo: 1,
        parentRevisionId: null,
        schemaVersion: 1,
        payloadHash: '0'.repeat(64),
        createdAt: fixture.time,
        createdBy: USER_ID,
        baselineId: baseline.id,
        projectId: project.id,
        sourceSnapshotHash: investmentDigest(before),
        selectedPeriodIds: [baseline.snapshot.periods[0]!.periodId],
        period: fixture.period,
        budgetBasis: 'period_cost' as const,
        interpretation:
          '선택한 원본 기간을 검토 기간으로 명시 매핑한 가정입니다. 원본 승인은 변경하지 않습니다.',
        evidence: [
          {
            scope: 'public' as const,
            dataType: 'user_assumption' as const,
            revisionId: 'baseline-mapping-review-v1',
            applicabilityRevisionId: 'selected-period-policy-v1',
          },
        ],
      }
    await write((repo) =>
      repo.insertMapping(identity, { baselineId: baseline.id, projectId: project.id }),
    )
    const bad = { ...value, sourceSnapshotHash: '0'.repeat(64) }
    await expect(
      write((repo) =>
        repo.saveMappingRevision(fixture.scope, {
          revision: { ...bad, payloadHash: computeInvestmentRevisionHash(bad) },
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(
      await write((repo) =>
        repo.saveMappingRevision(fixture.scope, {
          revision: { ...value, payloadHash: computeInvestmentRevisionHash(value) },
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ),
    ).toBe(true)
    const fixed = await repository.readFixedApprovedBaseline(fixture.scope, baseline.id)
    expect(fixed?.amount.amount.toString()).toBe(
      Decimal.parse(baseline.snapshot.periods[0]!.amount).toString(),
    )
    const current = await reserve({ ...reserved(), amount: fixed!.amount })
    const linked = linkReservedBudget(authorization, current, randomUUID(), fixed!)
    expect(
      await write((repo) =>
        repo.replaceCurrentLink(fixture.scope, {
          expectedAuthorizationId: authorization.id,
          expectedCurrentLinkId: current.id,
          ...linked,
        }),
      ),
    ).toBe(true)
    expect(
      summarizeBudgetCommitments(
        authorization,
        await repository.listAuthorizationLinks(fixture.scope, authorization.id),
        [],
      ).limitUsed.equals(current.amount),
    ).toBe(true)
    expect(
      (
        await fixture.database.client.query<{ snapshot: unknown }>(
          'select snapshot from budget_baselines where id=$1',
          [baseline.id],
        )
      ).rows[0]!.snapshot,
    ).toEqual(before)
    const contractIdentity = { ...fixture.identity, id: randomUUID() },
      contractRevisionId = randomUUID(),
      evidence = {
        scope: 'public' as const,
        dataType: 'synthetic_fixture' as const,
        revisionId: 'mock-paid-v1',
        applicabilityRevisionId: 'mock-cash-policy-v1',
      }
    const contract = {
      ...fixture.scope,
      id: contractRevisionId,
      entityId: contractIdentity.id,
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdAt: fixture.time,
      createdBy: USER_ID,
      name: '합성 지급 계약',
      counterparty: '합성 공급자',
      status: 'hypothesis' as const,
      currency: 'USD',
      effectivePeriod: fixture.period,
      publicPriceReleaseId: null,
      executedAt: null,
      renewalNoticeAt: null,
      renewalNoticeTimeZone: null,
      termination: 'unknown' as const,
      recognitionPolicyRevisionId: null,
      evidence: [evidence],
      paymentEvents: [
        {
          ...fixture.scope,
          id: 'mock-payment-v1',
          at: fixture.period.start,
          amount: Money.of(Decimal.parse('-25'), 'USD'),
          kind: 'payment' as const,
          paymentStatus: 'paid' as const,
          confidence: 'hypothesis' as const,
          originRevision: { entityId: contractIdentity.id, revisionId: contractRevisionId },
          evidence: [evidence],
        },
      ],
    }
    await fixture.database.db.transaction(async (tx) => {
      const contracts = new DrizzleEnterpriseCommercialContractRepository(
        tx as unknown as PlatformDatabase,
        true,
      )
      await contracts.insert(contractIdentity)
      await contracts.saveRevision(fixture.scope, {
        revision: { ...contract, payloadHash: computeInvestmentRevisionHash(contract) },
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
    })
    await write((repo) =>
      repo.appendAllocationPayment(fixture.scope, {
        allocationId: current.allocationId,
        contractRevisionId,
        cashEventId: 'mock-payment-v1',
      }),
    )
    await write((repo) =>
      repo.appendAllocationPayment(fixture.scope, {
        allocationId: current.allocationId,
        contractRevisionId,
        cashEventId: 'mock-payment-v1',
      }),
    )
    const payments = await repository.listAllocationPayments(fixture.scope, authorization.id)
    expect(payments).toHaveLength(1)
    expect(payments[0]!.event.confidence).toBe('hypothesis')
    const state = summarizeBudgetCommitments(
      authorization,
      await repository.listAuthorizationLinks(fixture.scope, authorization.id),
      payments,
    )
    expect(state.cashPaid.amount.toString()).toBe('25')
    expect(state.limitUsed.equals(current.amount)).toBe(true)
    expect(state.remaining.equals(authorization.limit.minus(current.amount))).toBe(true)
  })
  it('저장소 우회 SQL도 현재 배정 합계의 승인 한도 초과를 commit하지 못한다', async () => {
    const current = await reserve(),
      next = {
        ...reserved(),
        amount: authorization.limit.plus(Money.of(Decimal.parse('1'), 'USD')),
      }
    await expect(
      fixture.database.db.transaction(async (tx) => {
        await tx.execute(
          sql`insert into enterprise_budget_allocations (id,organization_id,data_mode,portfolio_id) values (${next.allocationId},${fixture.scope.organizationId},${fixture.scope.dataMode},${fixture.identity.id})`,
        )
        await tx.execute(
          sql`insert into enterprise_budget_links (id,organization_id,data_mode,allocation_id,authorization_id,portfolio_revision_id,supersedes_link_id,split_group_id,baseline_mapping_revision_id,baseline_id,period_start,period_end,time_zone,amount,currency,budget_basis,status,payload_hash,payload) select ${next.id},organization_id,data_mode,${next.allocationId},authorization_id,portfolio_revision_id,null,null,null,null,period_start,period_end,time_zone,${next.amount.amount.toString()},currency,budget_basis,'reserved',${investmentDigest(next)},${JSON.stringify(investmentJson(next))}::jsonb from enterprise_budget_links where id=${current.id}`,
        )
        await tx.execute(
          sql`update enterprise_budget_allocations set current_link_id=${next.id} where id=${next.allocationId}`,
        )
      }),
    ).rejects.toThrow()
    expect(
      (await fixture.database.client.query('select id from enterprise_budget_links')).rows,
    ).toHaveLength(1)
  })
})
