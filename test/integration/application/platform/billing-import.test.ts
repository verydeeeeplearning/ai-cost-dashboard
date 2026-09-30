import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type {
  BillingTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { PrepareBillingImport } from '@/application/platform/use-cases/billing/prepare-billing-import'
import {
  ListBillingImports,
  ReadBillingImport,
} from '@/application/platform/use-cases/billing/read-billing-imports'
import type { Actor } from '@/domain/platform/access/authorize'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { BillingCsvParser } from '@/infrastructure/import/billing-csv-parser'
import { CryptoIdGenerator } from '@/infrastructure/system/system-services'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import {
  ORG_ID,
  SECOND_ORG_ID,
  SECOND_USER_ID,
  USER_ID,
  seedPlatformIdentity,
} from '../../../support/platform-db'

const NOW = new Date('2026-10-01T00:00:00.000Z')
const ADMIN: Actor = {
  kind: 'user',
  userId: USER_ID,
  verifiedEmail: 'owner@example.com',
  memberships: [
    { organizationId: ORG_ID, roles: ['admin'] },
    { organizationId: SECOND_ORG_ID, roles: ['admin'] },
  ],
  platformRoles: [],
}
const EDITOR: Actor = {
  kind: 'user',
  userId: SECOND_USER_ID,
  verifiedEmail: 'member@example.com',
  memberships: [{ organizationId: ORG_ID, roles: ['editor'] }],
  platformRoles: [],
}
const context = (actor: Actor = ADMIN): RequestContext => ({
  actor,
  requestId: 'request-billing',
  now: NOW,
})

export const BILLING_HEADER =
  'external_account_id,period_start,period_end,record_kind,source_record_id,cost_kind,amount,currency,component,external_project_id'
export const billingCsv = (rows: readonly string[]) => [BILLING_HEADER, ...rows].join('\n')
const VALID = billingCsv([
  'acct,2026-09-01,2026-09-02,cost,r1,reported_cost,12.50,USD,charge,proj_a',
  'acct,2026-09-02,2026-09-03,cost,r2,reported_cost,-2,USD,credit,proj_a',
])
const WITH_ERROR = billingCsv([
  'acct,2026-09-01,2026-09-02,cost,r1,reported_cost,12.50,USD,charge,proj_a',
  'acct,2026-09-02,2026-09-03,cost,r2,reported_cost,,USD,charge,proj_a',
  'acct,2026-09-03,2026-09-04,cost,r3,reported_cost,1,USD,tax,proj_a',
])
const bytes = (text: string) => new TextEncoder().encode(text)

async function rejected(promise: Promise<unknown>) {
  try {
    await promise
  } catch (cause) {
    const error = cause as { code: string; fieldErrors?: { code: string }[] }
    return [error.code, ...(error.fieldErrors ?? []).map(({ code }) => code)]
  }
  throw new Error('요청이 거부되지 않았다.')
}

/** 실제 트랜잭션의 billing 포트 일부를 바꾸는 시험용 작업 단위다. */
function unitWith(
  base: DrizzleUnitOfWork,
  override: (tx: BillingTransactionalPorts) => Partial<BillingTransactionalPorts['billing']>,
): UnitOfWork<BillingTransactionalPorts> {
  return {
    run: (work) =>
      base.run((tx) =>
        work({ ...tx, billing: Object.assign(Object.create(tx.billing), override(tx)) }),
      ),
  }
}

describe('실적 파일의 미리보기 등록과 조회(2C 7-3, Test 7.7)', () => {
  let database: TestDatabase
  let unitOfWork: DrizzleUnitOfWork
  const importer = (unit: UnitOfWork<BillingTransactionalPorts> = unitOfWork) =>
    new PrepareBillingImport({
      unitOfWork: unit,
      parser: new BillingCsvParser(),
      ids: new CryptoIdGenerator(),
      hasher: new Sha256Hasher(),
    })
  const upload = async (
    text: string,
    actor: Actor = ADMIN,
    options: {
      organizationId?: string
      columnMap?: Record<string, never>
      unit?: UnitOfWork<BillingTransactionalPorts>
    } = {},
  ) => {
    const use = importer(options.unit)
    const prepared = await use.prepare({
      organizationId: options.organizationId ?? ORG_ID,
      provider: 'openai',
      fileName: '../../9월 청구.csv',
      bytes: bytes(text),
      ...(options.columnMap === undefined ? {} : { columnMap: options.columnMap }),
    })
    return use.execute(context(actor), prepared)
  }
  const count = async (table: string) =>
    Number(
      (await database.client.query<{ count: string }>(`select count(*) as count from ${table}`))
        .rows[0]!.count,
    )

  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
    unitOfWork = new DrizzleUnitOfWork(database.db)
  })
  afterEach(async () => database.close())

  it('원문·해시·행 문제·합계를 미리보기 배치로 저장하고, 현재 실적 포인터는 바꾸지 않는다', async () => {
    // Act
    const detail = await upload(WITH_ERROR)

    // Assert
    expect(detail.duplicate).toBe(false)
    expect(detail.import).toMatchObject({
      provider: 'openai',
      externalAccountId: 'acct',
      sourceKind: 'csv',
      recordKind: 'cost',
      costKind: 'reported_cost',
      grain: 'day',
      periodStart: '2026-09-01',
      periodEnd: '2026-09-04',
      fileName: '9월 청구.csv',
      fileHash: createHash('sha256').update(bytes(WITH_ERROR)).digest('hex'),
      status: 'previewed',
      rowCount: 3,
      errorCount: 1,
      validRowCount: 2,
      totals: {
        costs: [
          { component: 'charge', currency: 'USD', amount: '12.5' },
          { component: 'tax', currency: 'USD', amount: '1' },
        ],
        usage: [],
      },
    })
    expect(detail.records.map(({ rowNumber, issues }) => [rowNumber, issues])).toEqual([
      [2, []],
      [3, [{ field: 'amount', code: 'AMOUNT_REQUIRED' }]],
      [4, []],
    ])
    expect(detail.confirmable).toEqual({ complete: false, partial: true })
    expect(detail.overlap).toEqual({ currentImportIds: [], includesComplete: false })
    const evidence = await database.client.query<{ raw_hash: string; byte_length: number }>(
      'select raw_hash, byte_length from source_evidence',
    )
    expect(evidence.rows).toEqual([
      { raw_hash: detail.import.fileHash, byte_length: bytes(WITH_ERROR).byteLength },
    ])
    expect(await count('billing_dataset_heads')).toBe(0)
    const audit = await database.client.query<{ action: string; target_id: string }>(
      "select action, target_id from audit_events where action like 'billing.%'",
    )
    expect(audit.rows).toEqual([{ action: 'billing.import_created', target_id: detail.import.id }])
  })

  it('같은 원문을 다시 올리면 기존 배치를 반환하고, 행을 다시 저장하지 않는다', async () => {
    // Arrange
    const first = await upload(VALID)

    // Act
    const second = await upload(VALID)

    // Assert
    expect(second.duplicate).toBe(true)
    expect(second.import.id).toBe(first.import.id)
    expect(await count('billing_records')).toBe(2)
    expect(await count('billing_imports')).toBe(1)
  })

  it('공급업체 CSV는 열 대응으로 읽고, 섞인 파일·금지 열·잘못된 공급업체 이름은 저장하지 않고 거부한다', async () => {
    // Act
    const mapped = await upload(
      'Account,Start,End,Kind,Line,Type,Cost,Currency,Item\nacct,2026-09-01,2026-10-01,cost,L1,invoiced_cost,99.9,USD,charge',
      ADMIN,
      {
        columnMap: {
          Account: 'externalAccountId',
          Start: 'periodStart',
          End: 'periodEnd',
          Kind: 'recordKind',
          Line: 'sourceRecordId',
          Type: 'costKind',
          Cost: 'amount',
          Item: 'component',
        } as unknown as Record<string, never>,
      },
    )
    const mixed = await rejected(
      upload(
        billingCsv([
          'acct,2026-09-01,2026-09-02,cost,r1,reported_cost,1,USD,charge,',
          'acct,2026-09-01,2026-09-02,cost,r2,invoiced_cost,1,USD,charge,',
        ]),
      ),
    )
    const forbidden = await rejected(upload(`${BILLING_HEADER},user_email\n`))
    const provider = await rejected(
      importer().prepare({
        organizationId: ORG_ID,
        provider: 'Open AI',
        fileName: 'x.csv',
        bytes: bytes(VALID),
      }),
    )

    // Assert
    expect(mapped.import).toMatchObject({ grain: 'month', costKind: 'invoiced_cost' })
    expect(mixed).toEqual(['INVALID_IMPORT', 'FILE_MIXED_COST_KIND'])
    expect(forbidden).toEqual(['INVALID_IMPORT', 'FORBIDDEN_COLUMN'])
    expect(provider).toEqual(['VALIDATION_FAILED', 'INVALID_PROVIDER'])
    expect(await count('billing_imports')).toBe(1)
  })

  it('저장 중 실패하면 원문·실행·배치·행을 하나도 남기지 않고, 조직 행 한도를 넘으면 거부한다', async () => {
    // Arrange
    const failing = unitWith(unitOfWork, () => ({
      insertRecords: async () => {
        throw new Error('저장 실패')
      },
    }))
    const full = unitWith(unitOfWork, () => ({ countRecords: async () => 99_999 }))

    // Act
    const failure = upload(VALID, ADMIN, { unit: failing })
    const quota = await rejected(upload(VALID, ADMIN, { unit: full }))

    // Assert
    await expect(failure).rejects.toThrow('저장 실패')
    expect(quota).toEqual(['QUOTA_EXCEEDED'])
    for (const table of ['source_evidence', 'ingestion_runs', 'billing_imports', 'billing_records'])
      expect(await count(table)).toBe(0)
  })

  it('청구 관리 권한이 없는 구성원은 403, 다른 조직의 사용자는 404이고, 관리자는 배치 목록과 행을 쪽 단위로 읽는다', async () => {
    // Arrange
    const detail = await upload(WITH_ERROR)
    const reader = new ReadBillingImport(unitOfWork)
    const outsider: Actor = {
      ...EDITOR,
      memberships: [{ organizationId: SECOND_ORG_ID, roles: ['admin'] }],
    }

    // Act
    const editorUpload = await rejected(upload(VALID, EDITOR))
    const editorRead = await rejected(
      reader.execute(context(EDITOR), detail.import.id, { afterRow: null }),
    )
    const outsiderRead = await rejected(
      reader.execute(context(outsider), detail.import.id, { afterRow: null }),
    )
    const page = await reader.execute(context(), detail.import.id, { afterRow: 2 })
    const list = await new ListBillingImports(unitOfWork).execute(context(), ORG_ID, {
      cursor: null,
    })

    // Assert
    expect(editorUpload).toEqual(['FORBIDDEN'])
    expect(editorRead).toEqual(['FORBIDDEN'])
    expect(outsiderRead).toEqual(['NOT_FOUND'])
    expect(page.records.map(({ rowNumber }) => rowNumber)).toEqual([3, 4])
    expect(list.items.map(({ id }) => id)).toEqual([detail.import.id])
  })
})
