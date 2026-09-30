import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleBillingRepository } from '@/infrastructure/db/repositories/billing-repository'
import { BILLING_T0, billingRow, seedBillingImport } from '../../support/billing-db'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import { ORG_ID, SECOND_ORG_ID, USER_ID, seedPlatformIdentity } from '../../support/platform-db'

const KEY = {
  organizationId: ORG_ID,
  provider: 'openai',
  externalAccountId: 'acct',
  recordKind: 'cost' as const,
  costKind: 'reported_cost',
}

describe('실적 저장소(2C 7-2, Test 7.4)', () => {
  let database: TestDatabase
  let billing: DrizzleBillingRepository

  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
    billing = new DrizzleBillingRepository(database.db)
  })
  afterEach(async () => database.close())

  it('조직의 청구 CSV 출처는 한 번만 만들고, 조직 범위의 billing_csv 출처다', async () => {
    // Act
    const first = await billing.ensureCsvSource(ORG_ID, randomUUID())
    const second = await billing.ensureCsvSource(ORG_ID, randomUUID())
    const other = await billing.ensureCsvSource(SECOND_ORG_ID, randomUUID())

    // Assert
    expect(second).toBe(first)
    expect(other).not.toBe(first)
    const rows = await database.client.query<{ kind: string; scope_key: string }>(
      'select kind, scope_key from catalog_sources where id=$1',
      [first],
    )
    expect(rows.rows).toEqual([{ kind: 'billing_csv', scope_key: `org:${ORG_ID}` }])
  })

  it('배치와 행을 저장하고 같은 조직에서만 읽으며, 행은 행 번호 순서로 1쪽씩 읽는다', async () => {
    // Arrange
    const record = await seedBillingImport(database, ORG_ID)
    await billing.insertRecords([
      billingRow(record.id, ORG_ID, 3),
      billingRow(record.id, ORG_ID, 2, { amount: '-1.5', component: 'credit' }),
      billingRow(record.id, ORG_ID, 4, {
        valid: false,
        included: false,
        amount: null,
        issues: [{ field: 'amount', code: 'AMOUNT_REQUIRED' }],
      }),
    ])

    // Act
    const first = await billing.listRecords(ORG_ID, record.id, { afterRow: null, limit: 2 })
    const second = await billing.listRecords(ORG_ID, record.id, {
      afterRow: first.nextCursor,
      limit: 2,
    })

    // Assert
    expect(record).toMatchObject({
      organizationId: ORG_ID,
      status: 'previewed',
      recordKind: 'cost',
      costKind: 'reported_cost',
      periodStart: '2026-09-01',
      periodEnd: '2026-09-03',
      validation: { validRowCount: 2 },
    })
    expect(await billing.findImport(SECOND_ORG_ID, record.id)).toBeNull()
    expect(await billing.findImportOrganization(record.id)).toBe(ORG_ID)
    expect(await billing.findImportByRun(ORG_ID, record.runId)).toMatchObject({ id: record.id })
    expect(first.items.map(({ rowNumber, amount }) => [rowNumber, amount])).toEqual([
      [2, '-1.5'],
      [3, '10'],
    ])
    expect(first.nextCursor).toBe(3)
    expect(second.items.map(({ rowNumber, issues }) => [rowNumber, issues])).toEqual([
      [4, [{ field: 'amount', code: 'AMOUNT_REQUIRED' }]],
    ])
    expect(second.nextCursor).toBeNull()
    expect(
      await billing.listRecords(SECOND_ORG_ID, record.id, { afterRow: null, limit: 10 }),
    ).toEqual({ items: [], nextCursor: null })
    expect(await billing.countRecords(ORG_ID)).toBe(3)
    expect(await billing.countRecords(SECOND_ORG_ID)).toBe(0)
  })

  it('배치 목록은 최근 배치부터 cursor로 나누어 반환한다', async () => {
    // Arrange
    const older = await seedBillingImport(database, ORG_ID, {
      createdAt: new Date('2026-09-30T00:00:00.000Z'),
    })
    const newer = await seedBillingImport(database, ORG_ID)
    await seedBillingImport(database, SECOND_ORG_ID)

    // Act
    const first = await billing.listImports(ORG_ID, { limit: 1, cursor: null })
    const second = await billing.listImports(ORG_ID, { limit: 1, cursor: first.nextCursor })

    // Assert
    expect(first.items.map(({ id }) => id)).toEqual([newer.id])
    expect(second.items.map(({ id }) => id)).toEqual([older.id])
    expect(second.nextCursor).toBeNull()
  })

  it('확정·반려는 상태와 처리자를 기록하고, 포인터는 자료 키와 기간으로 찾아 바꾼다', async () => {
    // Arrange
    const first = await seedBillingImport(database, ORG_ID)
    const second = await seedBillingImport(database, ORG_ID)
    const rejected = await seedBillingImport(database, ORG_ID)
    const head = (
      currentImportId: string,
      rangeStart: string,
      rangeEnd: string,
      generation = 1,
    ) => ({
      ...KEY,
      rangeStart,
      rangeEnd,
      grain: 'day' as const,
      currentImportId,
      completeness: 'complete' as const,
      generation,
    })

    // Act
    await billing.markConfirmed(first.id, { completeness: 'complete', by: USER_ID, at: BILLING_T0 })
    await billing.markRejected(rejected.id, { reason: '중복 파일', by: USER_ID, at: BILLING_T0 })
    await billing.insertHeads([
      head(first.id, '2026-09-01', '2026-09-02'),
      head(first.id, '2026-09-02', '2026-09-03'),
    ])
    const locked = await billing.lockOverlappingHeads(KEY, '2026-09-02', '2026-09-10')
    await billing.markConfirmed(second.id, {
      completeness: 'complete',
      by: USER_ID,
      at: BILLING_T0,
    })
    await billing.deleteHeads(KEY, ['2026-09-02'])
    await billing.insertHeads([head(second.id, '2026-09-02', '2026-09-03', 2)])

    // Assert
    expect(await billing.findImport(ORG_ID, first.id)).toMatchObject({
      status: 'confirmed',
      completeness: 'complete',
      confirmedBy: USER_ID,
      confirmedAt: BILLING_T0,
    })
    expect(await billing.findImport(ORG_ID, rejected.id)).toMatchObject({
      status: 'rejected',
      rejectReason: '중복 파일',
      rejectedBy: USER_ID,
    })
    expect(locked).toEqual([head(first.id, '2026-09-02', '2026-09-03')])
    expect(await billing.findOverlappingHeads(KEY, '2026-09-01', '2026-10-01')).toEqual([
      head(first.id, '2026-09-01', '2026-09-02'),
      head(second.id, '2026-09-02', '2026-09-03', 2),
    ])
    expect(
      await billing.findOverlappingHeads(
        { ...KEY, costKind: 'invoiced_cost' },
        '2026-09-01',
        '2026-10-01',
      ),
    ).toEqual([])
  })
})
