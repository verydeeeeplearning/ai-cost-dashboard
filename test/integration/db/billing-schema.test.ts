import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleBillingRepository } from '@/infrastructure/db/repositories/billing-repository'
import { BILLING_T0, billingRow, seedBillingImport } from '../../support/billing-db'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import { ORG_ID, SECOND_ORG_ID, USER_ID, seedPlatformIdentity } from '../../support/platform-db'

const PROJECT_ID = '00000000-0000-4000-8000-000000000401'

describe('실적 DB의 범위·불변·포인터 규칙(2C 7-2, Test 7.4)', () => {
  let database: TestDatabase
  let billing: DrizzleBillingRepository

  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
    billing = new DrizzleBillingRepository(database.db)
  })
  afterEach(async () => database.close())

  const query = (text: string, values: unknown[] = []) => database.client.query(text, values)

  it('다른 조직의 배치에 실적 행을 연결할 수 없고, 정상 행은 비용·사용량별 필수 값이 있어야 한다', async () => {
    // Arrange
    const record = await seedBillingImport(database, ORG_ID)

    // Act
    const otherOrganization = billing.insertRecords([billingRow(record.id, SECOND_ORG_ID, 2)])
    const costWithoutAmount = billing.insertRecords([
      billingRow(record.id, ORG_ID, 3, { amount: null }),
    ])
    const usageWithoutUnit = billing.insertRecords([
      billingRow(record.id, ORG_ID, 4, {
        recordKind: 'usage',
        costKind: null,
        component: null,
        amount: null,
        currency: null,
        quantity: '10',
        unit: null,
      }),
    ])
    const invalidIncluded = billing.insertRecords([
      billingRow(record.id, ORG_ID, 5, { valid: false, included: true }),
    ])

    // Assert
    await expect(otherOrganization).rejects.toThrow()
    await expect(costWithoutAmount).rejects.toThrow()
    await expect(usageWithoutUnit).rejects.toThrow()
    await expect(invalidIncluded).rejects.toThrow()
  })

  it('배치는 삭제할 수 없고, 원문·범위는 바꿀 수 없으며, 상태는 previewed에서 한 번만 바뀐다', async () => {
    // Arrange
    const record = await seedBillingImport(database, ORG_ID)

    // Act
    const changeHash = query(`update billing_imports set file_hash=repeat('a',64) where id=$1`, [
      record.id,
    ])
    const remove = query('delete from billing_imports where id=$1', [record.id])
    await billing.markConfirmed(record.id, {
      completeness: 'complete',
      by: USER_ID,
      at: BILLING_T0,
    })
    const rejectAfterConfirm = billing.markRejected(record.id, {
      reason: '다시 반려',
      by: USER_ID,
      at: BILLING_T0,
    })

    // Assert
    await expect(changeHash).rejects.toThrow()
    await expect(remove).rejects.toThrow()
    await expect(rejectAfterConfirm).rejects.toThrow()
    expect((await billing.findImport(ORG_ID, record.id))?.status).toBe('confirmed')
  })

  it('실적 행은 삭제할 수 없고, 포함 여부만 previewed 배치에서 바꿀 수 있다', async () => {
    // Arrange
    const record = await seedBillingImport(database, ORG_ID)
    await billing.insertRecords([
      billingRow(record.id, ORG_ID, 2),
      billingRow(record.id, ORG_ID, 3),
    ])

    // Act
    const changeAmount = query(`update billing_records set amount=0 where import_id=$1`, [
      record.id,
    ])
    await billing.setIncluded(record.id, [3])
    const included = (await billing.listAllRecords(ORG_ID, record.id)).map((row) => row.included)
    await billing.markConfirmed(record.id, { completeness: 'partial', by: USER_ID, at: BILLING_T0 })
    const afterConfirm = billing.setIncluded(record.id, [2, 3])
    const remove = query('delete from billing_records where import_id=$1', [record.id])

    // Assert
    await expect(changeAmount).rejects.toThrow()
    expect(included).toEqual([false, true])
    await expect(afterConfirm).rejects.toThrow()
    await expect(remove).rejects.toThrow()
  })

  it('현재 포인터는 같은 계정·종류·범위의 확정 배치만 가리킨다', async () => {
    // Arrange
    const previewed = await seedBillingImport(database, ORG_ID)
    const confirmed = await seedBillingImport(database, ORG_ID)
    await billing.markConfirmed(confirmed.id, {
      completeness: 'complete',
      by: USER_ID,
      at: BILLING_T0,
    })
    const key = {
      organizationId: ORG_ID,
      provider: 'openai',
      externalAccountId: 'acct',
      recordKind: 'cost' as const,
      costKind: 'reported_cost',
    }
    const head = (currentImportId: string, overrides = {}) => ({
      ...key,
      rangeStart: '2026-09-01',
      rangeEnd: '2026-09-02',
      grain: 'day' as const,
      currentImportId,
      completeness: 'complete' as const,
      generation: 1,
      ...overrides,
    })

    // Act
    const toPreviewed = billing.insertHeads([head(previewed.id)])
    const otherAccount = billing.insertHeads([head(confirmed.id, { externalAccountId: 'other' })])
    const outOfRange = billing.insertHeads([
      head(confirmed.id, { rangeStart: '2026-09-05', rangeEnd: '2026-09-06' }),
    ])
    await billing.insertHeads([head(confirmed.id)])

    // Assert
    await expect(toPreviewed).rejects.toThrow()
    await expect(otherAccount).rejects.toThrow()
    await expect(outOfRange).rejects.toThrow()
    expect(await billing.findOverlappingHeads(key, '2026-09-01', '2026-09-30')).toEqual([
      head(confirmed.id),
    ])
  })

  it('같은 외부 차원의 매핑 기간은 겹칠 수 없고, 열린 매핑의 종료일만 한 번 채울 수 있다', async () => {
    // Arrange
    await query(
      `insert into projects (id, organization_id, name, default_currency, created_by)
       values ($1, $2, '실적 시험', 'USD', $3)`,
      [PROJECT_ID, ORG_ID, USER_ID],
    )
    const insert = (validFrom: string, validUntil: string | null, version: number) =>
      query(
        `insert into billing_project_mappings (id, organization_id, provider, external_account_id,
           dimension_type, dimension_id, project_id, valid_from, valid_until, mapping_version, created_by)
         values ($1, $2, 'openai', 'acct', 'project', 'proj_a', $3, $4, $5, $6, $7)`,
        [randomUUID(), ORG_ID, PROJECT_ID, validFrom, validUntil, version, USER_ID],
      )
    await insert('2026-09-01', null, 1)

    // Act
    const overlapping = insert('2026-09-15', '2026-10-01', 2)
    await query(
      `update billing_project_mappings set valid_until='2026-09-15' where mapping_version=1`,
    )
    await insert('2026-09-15', null, 2)
    const reopen = query(
      `update billing_project_mappings set valid_until='2026-09-20' where mapping_version=1`,
    )
    const remove = query('delete from billing_project_mappings where mapping_version=1')

    // Assert
    await expect(overlapping).rejects.toThrow()
    await expect(reopen).rejects.toThrow()
    await expect(remove).rejects.toThrow()
    const rows = await query(
      'select valid_from::text, valid_until::text from billing_project_mappings order by mapping_version',
    )
    expect(rows.rows).toEqual([
      { valid_from: '2026-09-01', valid_until: '2026-09-15' },
      { valid_from: '2026-09-15', valid_until: null },
    ])
  })
})
