import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { BillingImportDetailDto } from '@/application/platform/dtos/billing'
import type { RequestContext } from '@/application/platform/request-context'
import { ConfirmBillingImport } from '@/application/platform/use-cases/billing/confirm-billing-import'
import { PrepareBillingImport } from '@/application/platform/use-cases/billing/prepare-billing-import'
import { RejectBillingImport } from '@/application/platform/use-cases/billing/read-billing-imports'
import type { Actor } from '@/domain/platform/access/authorize'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { BillingCsvParser } from '@/infrastructure/import/billing-csv-parser'
import { CryptoIdGenerator } from '@/infrastructure/system/system-services'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { ORG_ID, SECOND_USER_ID, USER_ID, seedPlatformIdentity } from '../../../support/platform-db'

const NOW = new Date('2026-10-01T00:00:00.000Z')
const ADMIN: Actor = {
  kind: 'user',
  userId: USER_ID,
  verifiedEmail: 'owner@example.com',
  memberships: [{ organizationId: ORG_ID, roles: ['admin'] }],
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
const HEADER =
  'external_account_id,period_start,period_end,record_kind,source_record_id,cost_kind,amount,currency,component'
/** 일별 행이다. 날짜(9월 d일)와 금액을 받는다. */
const day = (d: number, amount: string, id = `r${d}`, costKind = 'reported_cost') => {
  const start = `2026-09-${String(d).padStart(2, '0')}`
  const end = `2026-09-${String(d + 1).padStart(2, '0')}`
  return `acct,${start},${end},cost,${id},${costKind},${amount},USD,charge`
}

async function rejected(promise: Promise<unknown>) {
  try {
    await promise
  } catch (cause) {
    const error = cause as {
      code: string
      fieldErrors?: { code: string }[]
      details?: Record<string, unknown> | null
    }
    return {
      codes: [error.code, ...(error.fieldErrors ?? []).map(({ code }) => code)],
      details: error.details ?? null,
    }
  }
  throw new Error('요청이 거부되지 않았다.')
}

describe('실적 배치의 확정·정정·반려(2C 7-4, Test 7.10)', () => {
  let database: TestDatabase
  let unitOfWork: DrizzleUnitOfWork
  let confirm: ConfirmBillingImport

  const upload = async (rows: readonly string[]): Promise<BillingImportDetailDto> => {
    const importer = new PrepareBillingImport({
      unitOfWork,
      parser: new BillingCsvParser(),
      ids: new CryptoIdGenerator(),
      hasher: new Sha256Hasher(),
    })
    const prepared = await importer.prepare({
      organizationId: ORG_ID,
      provider: 'openai',
      fileName: 'billing.csv',
      bytes: new TextEncoder().encode([HEADER, ...rows].join('\n')),
    })
    return importer.execute(context(), prepared)
  }
  const heads = async () =>
    (
      await database.client.query<{
        range_start: string
        current_import_id: string
        completeness: string
        generation: number
        cost_kind: string
      }>(
        `select range_start::text, current_import_id, completeness, generation, cost_kind
         from billing_dataset_heads order by cost_kind, range_start`,
      )
    ).rows

  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
    unitOfWork = new DrizzleUnitOfWork(database.db)
    confirm = new ConfirmBillingImport(unitOfWork)
  })
  afterEach(async () => database.close())

  it('문제가 없는 파일은 완전한 자료로 확정하고, 행이 있는 날짜마다 현재 포인터를 만든다', async () => {
    // Arrange
    const detail = await upload([day(1, '10'), day(3, '5')])

    // Act
    const confirmed = await confirm.execute(context(), detail.import.id, {
      fileHash: detail.import.fileHash,
      expectedCurrentImportIds: [],
    })

    // Assert
    expect(confirmed.import).toMatchObject({ status: 'confirmed', completeness: 'complete' })
    expect(confirmed.confirmable).toEqual({ complete: false, partial: false })
    expect(await heads()).toEqual([
      expect.objectContaining({ range_start: '2026-09-01', current_import_id: detail.import.id }),
      expect.objectContaining({ range_start: '2026-09-03', current_import_id: detail.import.id }),
    ])
    const audit = await database.client.query<{ details: Record<string, unknown> }>(
      "select details from audit_events where action='billing.import_confirmed'",
    )
    expect(audit.rows[0]?.details).toMatchObject({ completeness: 'complete', rows: 2, ranges: 2 })
  })

  it('행 문제가 있으면 전체 확정을 거부하고, 선택한 정상 행만 부분 자료로 확정한다', async () => {
    // Arrange
    const detail = await upload([day(1, '10'), day(2, ''), day(3, '5')])
    const base = { fileHash: detail.import.fileHash, expectedCurrentImportIds: [] }

    // Act
    const whole = await rejected(confirm.execute(context(), detail.import.id, base))
    const withInvalid = await rejected(
      confirm.execute(context(), detail.import.id, { ...base, selectedRows: [2, 3] }),
    )
    const partial = await confirm.execute(context(), detail.import.id, {
      ...base,
      selectedRows: [2],
    })

    // Assert
    expect(whole.codes).toEqual(['VALIDATION_FAILED', 'IMPORT_HAS_ERRORS'])
    expect(withInvalid.codes).toEqual(['VALIDATION_FAILED', 'SELECTED_ROW_INVALID'])
    expect(partial.import).toMatchObject({ status: 'confirmed', completeness: 'partial' })
    expect(partial.records.map(({ rowNumber, included }) => [rowNumber, included])).toEqual([
      [2, true],
      [3, false],
      [4, false],
    ])
    expect(await heads()).toEqual([
      expect.objectContaining({ range_start: '2026-09-01', completeness: 'partial' }),
    ])
  })

  it('겹치는 기간의 현재 배치는 대체를 명시해야 하고, 대체하면 겹친 날짜의 포인터만 바꾸며 이전 배치를 보존한다', async () => {
    // Arrange
    const first = await upload([day(1, '10'), day(2, '20')])
    await confirm.execute(context(), first.import.id, {
      fileHash: first.import.fileHash,
      expectedCurrentImportIds: [],
    })
    const correction = await upload([day(2, '25', 'r2-fixed'), day(3, '5')])

    // Act
    const noReplace = await rejected(
      confirm.execute(context(), correction.import.id, {
        fileHash: correction.import.fileHash,
        expectedCurrentImportIds: [first.import.id],
      }),
    )
    const stale = await rejected(
      confirm.execute(context(), correction.import.id, {
        fileHash: correction.import.fileHash,
        expectedCurrentImportIds: [],
        replace: true,
      }),
    )
    await confirm.execute(context(), correction.import.id, {
      fileHash: correction.import.fileHash,
      expectedCurrentImportIds: [first.import.id],
      replace: true,
    })

    // Assert
    expect(correction.overlap).toEqual({
      currentImportIds: [first.import.id],
      includesComplete: true,
    })
    expect(noReplace).toEqual({
      codes: ['ACTUAL_SOURCE_OVERLAP'],
      details: { currentImportIds: [first.import.id] },
    })
    expect(stale.codes).toEqual(['BILLING_IMPORT_CONFLICT'])
    expect(
      (await heads()).map(({ range_start, current_import_id, generation }) => [
        range_start,
        current_import_id === first.import.id ? 'first' : 'correction',
        generation,
      ]),
    ).toEqual([
      ['2026-09-01', 'first', 1],
      ['2026-09-02', 'correction', 2],
      ['2026-09-03', 'correction', 1],
    ])
    const kept = await database.client.query<{ status: string; rows: number }>(
      `select i.status, count(r.id)::int as rows from billing_imports i
       join billing_records r on r.import_id = i.id where i.id=$1 group by i.status`,
      [first.import.id],
    )
    expect(kept.rows).toEqual([{ status: 'confirmed', rows: 2 }])
  })

  it('부분 자료는 완전한 자료를 대체하지 못하고, 다른 비용 종류의 같은 날짜는 별도 자료다', async () => {
    // Arrange
    const complete = await upload([day(1, '10')])
    await confirm.execute(context(), complete.import.id, {
      fileHash: complete.import.fileHash,
      expectedCurrentImportIds: [],
    })
    const partial = await upload([day(1, '11', 'p1'), day(2, '')])
    const invoiced = await upload([day(1, '12', 'i1', 'invoiced_cost')])

    // Act
    const replaced = await rejected(
      confirm.execute(context(), partial.import.id, {
        fileHash: partial.import.fileHash,
        expectedCurrentImportIds: [complete.import.id],
        replace: true,
        selectedRows: [2],
      }),
    )
    await confirm.execute(context(), invoiced.import.id, {
      fileHash: invoiced.import.fileHash,
      expectedCurrentImportIds: [],
    })

    // Assert
    expect(replaced.codes).toEqual(['ACTUAL_SOURCE_OVERLAP'])
    expect((await heads()).map(({ cost_kind, range_start }) => [cost_kind, range_start])).toEqual([
      ['invoiced_cost', '2026-09-01'],
      ['reported_cost', '2026-09-01'],
    ])
  })

  it('월별 자료로 같은 달의 일별 자료를 대체하면 그 달의 일별 포인터를 지우고 월 포인터 1개를 만든다', async () => {
    // Arrange
    const daily = await upload([day(1, '10'), day(2, '20')])
    await confirm.execute(context(), daily.import.id, {
      fileHash: daily.import.fileHash,
      expectedCurrentImportIds: [],
    })
    const monthly = await upload([
      'acct,2026-09-01,2026-10-01,cost,m9,reported_cost,300,USD,charge',
    ])

    // Act
    const overlap = await rejected(
      confirm.execute(context(), monthly.import.id, {
        fileHash: monthly.import.fileHash,
        expectedCurrentImportIds: [daily.import.id],
      }),
    )
    await confirm.execute(context(), monthly.import.id, {
      fileHash: monthly.import.fileHash,
      expectedCurrentImportIds: [daily.import.id],
      replace: true,
    })

    // Assert
    expect(overlap.codes).toEqual(['ACTUAL_SOURCE_OVERLAP'])
    expect(await heads()).toEqual([
      expect.objectContaining({
        range_start: '2026-09-01',
        current_import_id: monthly.import.id,
        generation: 2,
      }),
    ])
  })

  it('파일 해시가 다르면 422, 이미 확정·반려한 배치는 409이고, 반려는 사유를 기록하며 행을 보존한다', async () => {
    // Arrange
    const first = await upload([day(1, '10')])
    const second = await upload([day(5, '10')])
    const reject = new RejectBillingImport(unitOfWork)

    // Act
    const wrongHash = await rejected(
      confirm.execute(context(), first.import.id, {
        fileHash: second.import.fileHash,
        expectedCurrentImportIds: [],
      }),
    )
    const noReason = await rejected(reject.execute(context(), second.import.id, { reason: ' ' }))
    const editor = await rejected(
      reject.execute(context(EDITOR), second.import.id, { reason: '중복' }),
    )
    const rejectedDetail = await reject.execute(context(), second.import.id, {
      reason: '다른 계정의 파일',
    })
    const confirmRejected = await rejected(
      confirm.execute(context(), second.import.id, {
        fileHash: second.import.fileHash,
        expectedCurrentImportIds: [],
      }),
    )
    const rejectAgain = await rejected(
      reject.execute(context(), second.import.id, { reason: '다시' }),
    )

    // Assert
    expect(wrongHash.codes).toEqual(['VALIDATION_FAILED', 'FILE_HASH_MISMATCH'])
    expect(noReason.codes).toEqual(['VALIDATION_FAILED', 'REQUIRED'])
    expect(editor.codes).toEqual(['FORBIDDEN'])
    expect(rejectedDetail.import).toMatchObject({
      status: 'rejected',
      rejectReason: '다른 계정의 파일',
    })
    expect(rejectedDetail.records).toHaveLength(1)
    expect(confirmRejected.codes).toEqual(['BILLING_IMPORT_CONFLICT'])
    expect(rejectAgain.codes).toEqual(['BILLING_IMPORT_CONFLICT'])
    const audit = await database.client.query<{ reason: string }>(
      "select reason from audit_events where action='billing.import_rejected'",
    )
    expect(audit.rows).toEqual([{ reason: '다른 계정의 파일' }])
  })
})
