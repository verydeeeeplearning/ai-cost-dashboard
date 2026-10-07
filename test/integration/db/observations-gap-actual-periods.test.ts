import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  CreateActualPeriodMapping,
  GetBudgetActuals,
  type CreateActualPeriodMappingInput,
} from '@/application/platform/use-cases/billing/budget-actuals'
import type { RequestContext } from '@/application/platform/request-context'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import {
  BASELINE_ID,
  NEXT_BASELINE_ID,
  insertBaseline,
  seedBudgetFoundation,
} from '../../support/platform-budget-db'
import { ORG_ID, USER_ID } from '../../support/platform-db'
import { PROJECT_ID } from '../../support/platform-project-db'

// 승인 예산과 실적 기간 대응의 합성 자료다. 환산 rate는 사용자가 넣은 가정 입력이며 공개 고정 환율을 대신하지 않는다.
describe('observations-gap: 실적 기간 대응의 경계 입력과 저장 한도', () => {
  let db: TestDatabase
  let mapper: CreateActualPeriodMapping
  let reader: GetBudgetActuals
  const context: RequestContext = {
    actor: {
      kind: 'user',
      userId: USER_ID,
      verifiedEmail: 'owner@example.com',
      memberships: [{ organizationId: ORG_ID, roles: ['admin'] }],
      platformRoles: [],
    },
    requestId: 'observations-gap-actuals',
    now: new Date('2026-10-01T03:00:00.000Z'),
  }
  const input: CreateActualPeriodMappingInput = {
    baselineId: BASELINE_ID,
    periods: [{ periodId: 'Y1', start: '2026-09-01', end: '2026-09-03' }],
    costScope: { components: ['charge', 'credit'], coverage: 'full' },
    conversionPolicy: { budgetAmounts: 'calculation', rate: null },
  }
  beforeAll(async () => {
    db = await createTestDatabase()
    await seedBudgetFoundation(db)
    await insertBaseline(db)
    await insertBaseline(db, {
      id: NEXT_BASELINE_ID,
      status: 'withdrawn',
      withdrawnBy: USER_ID,
      withdrawnAt: context.now,
      withdrawalReason: '합성 예산 철회',
    })
    const unitOfWork = new DrizzleUnitOfWork(db.db),
      hasher = new Sha256Hasher()
    mapper = new CreateActualPeriodMapping({ unitOfWork, hasher, ids: { next: randomUUID } })
    reader = new GetBudgetActuals(unitOfWork, hasher)
  }, 180000)
  afterAll(async () => {
    await db?.close()
  })
  async function snapshot() {
    const tables = ['actual_period_mappings', 'audit_events']
    const state: unknown[] = []
    for (const table of tables) {
      state.push(
        (
          await db.client.query(
            'select to_jsonb(t) as row from ' + table + ' t order by to_jsonb(t)::text',
          )
        ).rows,
      )
    }
    return state
  }
  async function denied(work: () => Promise<unknown>, code: string, fieldCode?: string) {
    const before = await snapshot()
    await expect(work()).rejects.toMatchObject({
      code,
      ...(fieldCode
        ? { fieldErrors: expect.arrayContaining([expect.objectContaining({ code: fieldCode })]) }
        : {}),
    })
    expect(await snapshot()).toEqual(before)
  }
  it.each([
    ['빈 구성요소', { components: [], coverage: 'full' }, 'COMPONENT_INVALID'],
    ['구성요소 중복', { components: ['charge', 'charge'], coverage: 'full' }, 'COMPONENT_INVALID'],
    ['없는 구성요소', { components: ['unknown'], coverage: 'full' }, 'COMPONENT_INVALID'],
    ['없는 범위 수준', { components: ['charge'], coverage: 'all' }, 'COVERAGE_INVALID'],
  ])('%s는 원장과 감사에 기록하지 않는다', async (_label, costScope, fieldCode) => {
    await denied(
      () => mapper.execute(context, PROJECT_ID, { ...input, costScope }),
      'VALIDATION_FAILED',
      fieldCode,
    )
  })
  it('예산 금액 종류 오류는 이미 찾은 범위 오류도 함께 반환한다', async () => {
    await denied(
      () =>
        mapper.execute(context, PROJECT_ID, {
          ...input,
          costScope: { components: [], coverage: 'full' },
          conversionPolicy: { budgetAmounts: 'cash', rate: null },
        }),
      'VALIDATION_FAILED',
      'BUDGET_AMOUNTS_INVALID',
    )
  })
  it.each([
    ['형식', { from: 'KRW', to: 'USD', rate: '1e3', asOf: '2026-10-01' }],
    ['영 환율', { from: 'KRW', to: 'USD', rate: '0', asOf: '2026-10-01' }],
    ['같은 통화', { from: 'USD', to: 'USD', rate: '1', asOf: '2026-10-01' }],
    ['유효하지 않은 날짜', { from: 'KRW', to: 'USD', rate: '0.001', asOf: '2026-99-99' }],
  ])('환산 가정의 %s 오류는 저장하지 않는다', async (_label, rate) => {
    await denied(
      () =>
        mapper.execute(context, PROJECT_ID, {
          ...input,
          conversionPolicy: { budgetAmounts: 'calculation', rate },
        }),
      'VALIDATION_FAILED',
      'RATE_INVALID',
    )
  })
  it('철회한 예산에 실적 기간을 추가하지 않는다', async () => {
    await denied(
      () => mapper.execute(context, PROJECT_ID, { ...input, baselineId: NEXT_BASELINE_ID }),
      'VALIDATION_FAILED',
      'BASELINE_WITHDRAWN',
    )
  })
  it('없는 예산은 다른 범위의 예산으로 대체하지 않는다', async () => {
    await denied(
      () => mapper.execute(context, PROJECT_ID, { ...input, baselineId: randomUUID() }),
      'NOT_FOUND',
    )
  })
  it('비인증 actor는 기간 대응을 저장하지 않는다', async () => {
    await denied(
      () => mapper.execute({ ...context, actor: { kind: 'anonymous' } }, PROJECT_ID, input),
      'UNAUTHENTICATED',
    )
  })
  it('현재 DB에 없는 사용자 actor는 기간 대응을 저장하지 않는다', async () => {
    const actor = context.actor
    if (actor.kind !== 'user') throw new Error('합성 actor 종류')
    await denied(
      () =>
        mapper.execute(
          { ...context, actor: { ...actor, userId: randomUUID() } },
          PROJECT_ID,
          input,
        ),
      'UNAUTHENTICATED',
    )
  })
  it('기간 대응이 아직 없는데 기존 ID를 기대하면 충돌한다', async () => {
    await denied(
      () => mapper.execute(context, PROJECT_ID, { ...input, expectedMappingId: randomUUID() }),
      'BILLING_MAPPING_CONFLICT',
    )
  })
  it('없는 기간 대응을 실적 조회의 분모로 사용하지 않는다', async () => {
    await denied(
      () =>
        reader.execute(context, PROJECT_ID, {
          baselineId: BASELINE_ID,
          periodMappingId: randomUUID(),
          costKind: 'reported_cost',
        }),
      'NOT_FOUND',
    )
  })
  it('유효 환산 가정은 정규화해 고정하고 승인 예산 통화를 유지한다', async () => {
    const saved = await mapper.execute(context, PROJECT_ID, {
      ...input,
      conversionPolicy: {
        budgetAmounts: 'calculation',
        rate: { from: 'KRW', to: 'USD', rate: '0.001000', asOf: '2026-10-01' },
      },
    })
    expect(saved).toMatchObject({
      budgetCurrency: 'USD',
      conversionPolicy: {
        budgetAmounts: 'calculation',
        rate: { from: 'KRW', to: 'USD', rate: '0.001', asOf: '2026-10-01' },
      },
    })
  })
  it('100개까지 기간 대응을 저장하고 101번째는 quota 오류로 보존한다', async () => {
    const count = await db.client.query<{ n: number }>(
      'select count(*)::int as n from actual_period_mappings',
    )
    for (let i = count.rows[0]!.n; i < 100; i++) await mapper.execute(context, PROJECT_ID, input)
    const before = await db.client.query<{ n: number }>(
      'select count(*)::int as n from actual_period_mappings',
    )
    expect(before.rows).toEqual([{ n: 100 }])
    await denied(() => mapper.execute(context, PROJECT_ID, input), 'QUOTA_EXCEEDED')
    const audit = await db.client.query<{ n: number }>(
      "select count(*)::int as n from audit_events where action='actuals.periods_created'",
    )
    expect(audit.rows).toEqual([{ n: 100 }])
  })
})
