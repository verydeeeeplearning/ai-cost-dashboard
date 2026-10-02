import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { RequestContext } from '@/application/platform/request-context'
import type {
  BillingTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { ActualsRepository } from '@/application/platform/ports/actuals'
import {
  CreateActualPeriodMapping,
  GetBudgetActuals,
} from '@/application/platform/use-cases/billing/budget-actuals'
import {
  CreateBillingMapping,
  ListBillingMappings,
} from '@/application/platform/use-cases/billing/billing-mappings'
import { ConfirmBillingImport } from '@/application/platform/use-cases/billing/confirm-billing-import'
import { PrepareBillingImport } from '@/application/platform/use-cases/billing/prepare-billing-import'
import type { Actor } from '@/domain/platform/access/authorize'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { BillingCsvParser } from '@/infrastructure/import/billing-csv-parser'
import { CryptoIdGenerator } from '@/infrastructure/system/system-services'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import {
  BASELINE_ID,
  insertBaseline,
  seedBudgetFoundation,
} from '../../../support/platform-budget-db'
import { ORG_ID, SECOND_ORG_ID, SECOND_USER_ID, USER_ID } from '../../../support/platform-db'
import { PROJECT_ID } from '../../../support/platform-project-db'

const NOW = new Date('2026-10-01T03:00:00.000Z')
const ADMIN: Actor = {
  kind: 'user',
  userId: USER_ID,
  verifiedEmail: 'owner@example.com',
  memberships: [{ organizationId: ORG_ID, roles: ['admin'] }],
  platformRoles: [],
}
const EDITOR: Actor = {
  ...ADMIN,
  userId: SECOND_USER_ID,
  memberships: [{ organizationId: ORG_ID, roles: ['editor'] }],
}
const context = (actor: Actor = ADMIN): RequestContext => ({
  actor,
  requestId: 'request-actuals',
  now: NOW,
})
const HEADER =
  'external_account_id,period_start,period_end,record_kind,source_record_id,cost_kind,amount,currency,component,external_project_id'
const row = (day: number, amount: string, project: string, component = 'charge') => {
  const start = `2026-09-${String(day).padStart(2, '0')}`
  const end = `2026-09-${String(day + 1).padStart(2, '0')}`
  return `acct,${start},${end},cost,${start}|${project}|${component},reported_cost,${amount},USD,${component},${project}`
}
const MAPPING = {
  provider: 'openai',
  externalAccountId: 'acct',
  dimensionType: 'project',
  dimensionId: 'proj_a',
  projectId: PROJECT_ID,
  validFrom: '2026-09-01',
}
const PERIODS = {
  baselineId: BASELINE_ID,
  periods: [{ periodId: 'Y1', start: '2026-09-01', end: '2026-09-03' }],
  costScope: { components: ['charge', 'credit'], coverage: 'full' },
  conversionPolicy: { budgetAmounts: 'calculation', rate: null },
} as const

async function rejected(promise: Promise<unknown>) {
  try {
    await promise
  } catch (cause) {
    const error = cause as { code: string; fieldErrors?: { code: string }[] }
    return [error.code, ...(error.fieldErrors ?? []).map(({ code }) => code)]
  }
  throw new Error('요청이 거부되지 않았다.')
}

describe('실적 배분·기간 대응·예산 대비 실적(2C 7-8, Test 7.22)', () => {
  let database: TestDatabase
  let unitOfWork: DrizzleUnitOfWork
  const ids = new CryptoIdGenerator()
  const hasher = new Sha256Hasher()

  const confirmCsv = async (rows: readonly string[]) => {
    const importer = new PrepareBillingImport({
      unitOfWork,
      parser: new BillingCsvParser(),
      ids,
      hasher,
    })
    const prepared = await importer.prepare({
      organizationId: ORG_ID,
      provider: 'openai',
      fileName: 'billing.csv',
      bytes: new TextEncoder().encode([HEADER, ...rows].join('\n')),
    })
    const detail = await importer.execute(context(), prepared)
    await new ConfirmBillingImport(unitOfWork).execute(context(), detail.import.id, {
      fileHash: detail.import.fileHash,
      expectedCurrentImportIds: [],
    })
    return detail.import.id
  }
  const createMapping = (input: Record<string, unknown>, actor: Actor = ADMIN) =>
    new CreateBillingMapping({ unitOfWork, ids }).execute(
      context(actor),
      ORG_ID,
      input as unknown as Parameters<CreateBillingMapping['execute']>[2],
    )
  const createPeriods = (input: Record<string, unknown>, actor: Actor = ADMIN) =>
    new CreateActualPeriodMapping({ unitOfWork, ids, hasher }).execute(
      context(actor),
      PROJECT_ID,
      input as unknown as Parameters<CreateActualPeriodMapping['execute']>[2],
    )

  beforeEach(async () => {
    database = await createTestDatabase()
    await seedBudgetFoundation(database)
    await insertBaseline(database)
    unitOfWork = new DrizzleUnitOfWork(database.db)
  })
  afterEach(async () => database.close())

  it.each(['배치', '금액', '매핑', '기간', '환율', '범위', '예산', '순서'] as const)(
    '같은 행 ID라도 금액과 근거의 변경을 지문으로 구분하며 순서는 정규화한다: %s',
    async (change) => {
      await confirmCsv([row(1, '10', 'proj_a'), row(2, '30', 'proj_a')])
      await createMapping({ ...MAPPING, expectedMappingVersion: 0 })
      const periods = await createPeriods(PERIODS)
      const input = {
        baselineId: BASELINE_ID,
        periodMappingId: periods.id,
        costKind: 'reported_cost',
      }
      const original = await new GetBudgetActuals(unitOfWork, hasher).execute(
        context(),
        PROJECT_ID,
        input,
      )
      // DB의 불변 행은 바꾸지 않고 읽은 자료 1개만 바꿔 ID만 해시하는 구현을 탐지한다.
      const changed: UnitOfWork<BillingTransactionalPorts> = {
        run: (work) =>
          unitOfWork.run(async (tx) =>
            work({
              ...tx,
              actuals: new Proxy(tx.actuals, {
                get(target, key) {
                  if (key === 'findPeriodMapping')
                    return async (...args: Parameters<ActualsRepository['findPeriodMapping']>) => {
                      const value = await target.findPeriodMapping(...args)
                      if (value === null) return value
                      if (change === '기간')
                        return {
                          ...value,
                          periods: [{ ...value.periods[0]!, start: '2026-09-02' }],
                        }
                      if (change === '환율')
                        return {
                          ...value,
                          conversionPolicy: {
                            ...value.conversionPolicy,
                            rate: { from: 'EUR', to: 'USD', rate: '1.1', asOf: '2026-09-01' },
                          },
                        }
                      if (change === '범위')
                        return {
                          ...value,
                          costScope: { components: ['charge'], coverage: 'partial' },
                        }
                      return value
                    }
                  if (key === 'listMappings')
                    return async (...args: Parameters<ActualsRepository['listMappings']>) => {
                      const values = await target.listMappings(...args)
                      return change === '매핑'
                        ? values.map((value) => ({ ...value, version: value.version + 1 }))
                        : change === '순서'
                          ? values.toReversed()
                          : values
                    }
                  if (key === 'listCostCoverage')
                    return async (...args: Parameters<ActualsRepository['listCostCoverage']>) => {
                      const values = await target.listCostCoverage(...args)
                      return change === '배치'
                        ? values.map((value) => ({
                            ...value,
                            importId: '00000000-0000-4000-8000-000000009999',
                          }))
                        : change === '순서'
                          ? values.toReversed()
                          : values
                    }
                  if (key === 'listCostLines')
                    return async (...args: Parameters<ActualsRepository['listCostLines']>) => {
                      const values = await target.listCostLines(...args)
                      return change === '금액'
                        ? values.map((value) => ({ ...value, amount: '99' }))
                        : change === '순서'
                          ? values.toReversed()
                          : values
                    }
                  const value = Reflect.get(target, key)
                  return typeof value === 'function' ? value.bind(target) : value
                },
              }),
              baselines: new Proxy(tx.baselines, {
                get(target, key) {
                  if (key === 'findInOrganizations')
                    return async (...args: Parameters<typeof target.findInOrganizations>) => {
                      const value = await target.findInOrganizations(...args)
                      return change === '예산' && value !== null
                        ? {
                            ...value,
                            snapshot: {
                              ...value.snapshot,
                              cumulative: '101',
                              periods: value.snapshot.periods.map((period) => ({
                                ...period,
                                amount: '101',
                              })),
                            },
                          }
                        : value
                    }
                  const value = Reflect.get(target, key)
                  return typeof value === 'function' ? value.bind(target) : value
                },
              }),
            }),
          ),
      }
      const next = await new GetBudgetActuals(changed, hasher).execute(
        { ...context(), now: new Date('2026-10-01T18:00:00Z') },
        PROJECT_ID,
        input,
      )
      if (change === '순서') expect(next.dataFingerprint).toBe(original.dataFingerprint)
      else expect(next.dataFingerprint).not.toBe(original.dataFingerprint)
      expect(next.baselineId).toBe(original.baselineId)
      expect(next.periodMappingId).toBe(original.periodMappingId)
    },
  )

  it('정확한 외부 차원만 조직 프로젝트에 매핑하고, 버전·기간 겹침·다른 조직 프로젝트를 거부하며, 미배분 차원을 금액과 함께 보여준다', async () => {
    // Arrange
    await confirmCsv([row(1, '10', 'proj_a'), row(2, '30', 'proj_a'), row(2, '5', 'proj_b')])

    // Act
    const first = await createMapping({ ...MAPPING, expectedMappingVersion: 0 })
    const stale = await rejected(createMapping({ ...MAPPING, expectedMappingVersion: 0 }))
    const overlap = await rejected(
      createMapping({ ...MAPPING, validFrom: '2026-09-01', expectedMappingVersion: 1 }),
    )
    const replaced = await createMapping({
      ...MAPPING,
      validFrom: '2026-10-01',
      expectedMappingVersion: 1,
    })
    const inexact = await rejected(
      createMapping({ ...MAPPING, dimensionId: 'proj_*', expectedMappingVersion: 2 }),
    )
    await database.client.query(
      `insert into projects
        (id, organization_id, name, purpose, client, default_currency, status, created_by)
       values ('00000000-0000-4000-8000-000000000499', $1, '다른 조직 프로젝트', '', '', 'USD', 'active', $2)`,
      [SECOND_ORG_ID, USER_ID],
    )
    const foreign = await rejected(
      createMapping({
        ...MAPPING,
        dimensionId: 'proj_b',
        projectId: '00000000-0000-4000-8000-000000000499',
        expectedMappingVersion: 2,
      }),
    )
    const editor = await rejected(
      createMapping({ ...MAPPING, dimensionId: 'proj_b', expectedMappingVersion: 2 }, EDITOR),
    )
    const listed = await new ListBillingMappings(unitOfWork).execute(context(), ORG_ID)

    // Assert
    expect(first.mapping).toMatchObject({ dimensionId: 'proj_a', validUntil: null, version: 1 })
    expect(first.closedMappingId).toBeNull()
    expect(stale).toEqual(['BILLING_MAPPING_CONFLICT'])
    expect(overlap).toEqual(['BILLING_MAPPING_CONFLICT'])
    expect(replaced.closedMappingId).toBe(first.mapping.id)
    expect(inexact).toEqual(['VALIDATION_FAILED', 'DIMENSION_NOT_EXACT'])
    expect(foreign).toEqual(['NOT_FOUND'])
    expect(editor).toEqual(['FORBIDDEN'])
    expect(listed.version).toBe(2)
    expect(
      listed.items.map(({ validFrom, validUntil, version }) => [validFrom, validUntil, version]),
    ).toEqual([
      ['2026-10-01', null, 2],
      ['2026-09-01', '2026-10-01', 1],
    ])
    expect(listed.unmapped).toEqual([
      {
        provider: 'openai',
        externalAccountId: 'acct',
        dimensionType: 'project',
        dimensionId: 'proj_b',
        costs: [{ costKind: 'reported_cost', currency: 'USD', amount: '5' }],
      },
    ])
    const audit = await database.client.query<{ action: string }>(
      "select action from audit_events where action = 'billing.mapping_created'",
    )
    expect(audit.rows).toHaveLength(2)
  })

  it('승인 예산의 모든 기간에 실제 날짜를 지정해야 기간 대응을 저장하고, 예산 승인과 실적 읽기 권한이 모두 필요하다', async () => {
    // Act
    const created = await createPeriods({ ...PERIODS, expectedMappingId: null })
    const stale = await rejected(createPeriods({ ...PERIODS, expectedMappingId: null }))
    const unknown = await rejected(
      createPeriods({
        ...PERIODS,
        periods: [{ periodId: 'Y2', start: '2026-09-01', end: '2026-09-03' }],
      }),
    )
    const badRate = await rejected(
      createPeriods({
        ...PERIODS,
        conversionPolicy: {
          budgetAmounts: 'display',
          rate: { from: 'USD', to: 'EUR', rate: '0.9', asOf: '2026-09-30' },
        },
      }),
    )
    const editor = await rejected(createPeriods(PERIODS, EDITOR))

    // Assert
    expect(created).toMatchObject({
      projectId: PROJECT_ID,
      baselineId: BASELINE_ID,
      periods: PERIODS.periods,
      budgetCurrency: 'USD',
    })
    expect(created.contentHash).toMatch(/^[a-f0-9]{64}$/)
    expect(stale).toEqual(['BILLING_MAPPING_CONFLICT'])
    expect(unknown).toEqual(['VALIDATION_FAILED', 'PERIOD_UNKNOWN', 'PERIOD_MISSING'])
    expect(badRate).toEqual(['VALIDATION_FAILED', 'RATE_CURRENCY_MISMATCH'])
    expect(editor).toEqual(['FORBIDDEN'])
    const audit = await database.client.query<{ action: string }>(
      "select action from audit_events where action = 'actuals.periods_created'",
    )
    expect(audit.rows).toHaveLength(1)
  })

  it('고정한 기간 대응·예산·현재 배치로 프로젝트 실적을 비교하고, 미배분 금액·자료 ID·비교 불가 사유를 반환한다', async () => {
    // Arrange
    const importId = await confirmCsv([
      row(1, '10', 'proj_a'),
      row(2, '30', 'proj_a'),
      row(2, '-2', 'proj_a', 'credit'),
      row(2, '3', 'proj_a', 'tax'),
      row(2, '5', 'proj_b'),
    ])
    await createMapping({ ...MAPPING, expectedMappingVersion: 0 })
    const periods = await createPeriods(PERIODS)
    const display = await createPeriods({
      ...PERIODS,
      conversionPolicy: { budgetAmounts: 'display', rate: null },
    })
    const read = (periodMappingId: string, costKind = 'reported_cost') =>
      new GetBudgetActuals(unitOfWork, hasher).execute(context(), PROJECT_ID, {
        baselineId: BASELINE_ID,
        periodMappingId,
        costKind,
      })

    // Act
    const summary = await read(periods.id)
    expect(summary).toHaveProperty('dataFingerprint', expect.stringMatching(/^[a-f0-9]{64}$/))
    expect(await read(periods.id)).toHaveProperty('dataFingerprint', summary.dataFingerprint)
    const krw = await read(display.id)
    const invoiced = await read(periods.id, 'invoiced_cost')
    const badKind = await rejected(read(periods.id, 'usage'))
    const foreign = await rejected(
      new GetBudgetActuals(unitOfWork, hasher).execute(
        context({ ...ADMIN, userId: SECOND_USER_ID }),
        PROJECT_ID,
        { baselineId: BASELINE_ID, periodMappingId: periods.id, costKind: 'reported_cost' },
      ),
    )

    // Assert
    expect(summary).toMatchObject({
      projectId: PROJECT_ID,
      baselineId: BASELINE_ID,
      periodMappingId: periods.id,
      costKind: 'reported_cost',
      budgetCurrency: 'USD',
      importIds: [importId],
      completeness: 'complete',
      unallocated: [{ currency: 'USD', amount: '5' }],
      total: { budget: '100', converted: '38', difference: '-62', changeRate: '-0.62' },
    })
    expect(summary.periods[0]).toMatchObject({
      periodId: 'Y1',
      label: '1년차',
      status: 'complete',
      actuals: [{ currency: 'USD', amount: '38' }],
      reasons: [],
    })
    expect(krw.budgetCurrency).toBe('KRW')
    expect(krw.periods[0]).toMatchObject({
      budget: '140000',
      converted: null,
      reasons: ['CURRENCY_MISMATCH'],
    })
    expect(invoiced.periods[0]).toMatchObject({ status: 'no_data', reasons: ['NO_DATA'] })
    expect(badKind).toEqual(['VALIDATION_FAILED', 'COST_KIND_INVALID'])
    expect(foreign).toEqual(['FORBIDDEN'])
  })
})
