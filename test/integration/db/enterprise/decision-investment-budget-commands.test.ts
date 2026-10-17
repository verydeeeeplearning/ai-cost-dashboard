import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { createDecisionWorkflowPostgres } from '../../../support/decision-workflow-postgres'
import { createInvestmentCommandOptionsFixture } from '../../../support/investment-command-options'
import { Decimal } from '@/domain/value-objects/decimal'
const owned = vi.hoisted(() => ({
  databases: [] as Awaited<ReturnType<typeof createDecisionWorkflowPostgres>>[],
}))
vi.mock('../../../support/db', () => ({
  createTestDatabase: async (onQuery?: (query: string) => void) => {
    const database = await createDecisionWorkflowPostgres(onQuery)
    owned.databases.push(database)
    return database
  },
}))
let fixture: Awaited<ReturnType<typeof createInvestmentCommandOptionsFixture>>
beforeAll(async () => {
  if (process.env.ENTERPRISE_TEST_POSTGRES_PORT)
    fixture = await createInvestmentCommandOptionsFixture()
}, 120_000)
afterAll(async () => {
  for (const database of owned.databases.splice(0)) await database.close()
})
it.skipIf(!process.env.ENTERPRISE_TEST_POSTGRES_PORT)(
  '실제 PostgreSQL에서 분할·프로젝트 연결·해제도 고정 승인과 기준선을 보존합니다',
  async () => {
    const { f, post, routes, fixed } = fixture
    const selected = await post(routes.portfolioDecide, 'decisions', {
      ...fixed,
      reason: '합성 선택',
      expectedCurrentDecisionId: null,
    })
    expect(selected.status, JSON.stringify(selected.body)).toBe(201)
    const approved = await post(routes.portfolioAuthorize, 'authorizations', {
      ...fixed,
      decisionRecordId: (selected.body as { id: string }).id,
      expectedCurrentAuthorizationId: null,
      limit: { amount: '1000000000', currency: 'USD' },
      budgetBasis: 'period_cost',
      reason: '합성 예산 명령 시험',
      conditions: ['실제 지급이 아닙니다.'],
    })
    expect(approved.status, JSON.stringify(approved.body)).toBe(201)
    const authId = (approved.body as { id: string }).id,
      allocationId = randomUUID(),
      firstPart = randomUUID(),
      secondPart = randomUUID()
    const total = Decimal.parse('400000000'),
      firstAmount = Decimal.parse(fixture.baseline.snapshot.periods[0]!.amount).toString(),
      secondAmount = total.minus(Decimal.parse(firstAmount)).toString()
    expect(Decimal.parse(secondAmount).compare(Decimal.parse('0'))).toBeGreaterThan(0)
    const identity = await f.database.client.query(
      'select * from enterprise_portfolios where id=$1',
      [fixture.view.identity.id],
    )
    const baselines = await f.database.client.query(
      'select id,status,snapshot from budget_baselines order by id',
    )
    const reserved = await post(routes.portfolioBudget, 'budget-links', {
      command: 'reserve',
      expectedAuthorizationId: authId,
      allocationId,
      expectedCurrentLinkId: null,
      amount: { amount: total.toString(), currency: 'USD' },
    })
    expect(reserved.status, JSON.stringify(reserved.body)).toBe(201)
    const split = await post(routes.portfolioBudgetSplit, 'budget-splits', {
      expectedAuthorizationId: authId,
      allocationId,
      expectedCurrentLinkId: (reserved.body as { link: { id: string } }).link.id,
      parts: [
        { allocationId: firstPart, amount: { amount: firstAmount, currency: 'USD' } },
        { allocationId: secondPart, amount: { amount: secondAmount, currency: 'USD' } },
      ],
    })
    expect(split.status, JSON.stringify(split.body)).toBe(201)
    const parts = (split.body as { next: { id: string; allocationId: string }[] }).next
    const first = parts.find((part) => part.allocationId === firstPart)!,
      second = parts.find((part) => part.allocationId === secondPart)!
    const linked = await post(routes.portfolioBudget, 'budget-links', {
      command: 'link',
      expectedAuthorizationId: authId,
      allocationId: firstPart,
      expectedCurrentLinkId: first.id,
      projectId: fixture.project.id,
      baselineId: fixture.baseline.id,
      periodMappingRevisionId: fixture.mappingRevisionId,
    })
    expect(linked.status, JSON.stringify(linked.body)).toBe(201)
    expect(linked.body).toMatchObject({
      baselineReapproved: false,
      link: { status: 'linked', amount: { amount: firstAmount, currency: 'USD' } },
      summary: { limitUsed: { amount: total.toString(), currency: 'USD' } },
    })
    for (const part of [
      { allocationId: firstPart, id: (linked.body as { link: { id: string } }).link.id },
      second,
    ]) {
      expect(
        await post(routes.portfolioBudget, 'budget-links', {
          command: 'release',
          expectedAuthorizationId: authId,
          allocationId: part.allocationId,
          expectedCurrentLinkId: part.id,
        }),
      ).toMatchObject({ status: 201 })
    }
    expect(
      (
        await f.database.client.query('select * from enterprise_portfolios where id=$1', [
          fixture.view.identity.id,
        ])
      ).rows,
    ).toEqual(identity.rows)
    expect(
      (await f.database.client.query('select id,status,snapshot from budget_baselines order by id'))
        .rows,
    ).toEqual(baselines.rows)
  },
  180_000,
)
