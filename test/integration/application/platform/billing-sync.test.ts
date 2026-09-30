import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type {
  BillingApiConnector,
  BillingApiPage,
  BillingApiRequest,
  BillingConnectionRegistry,
} from '@/application/platform/ports/billing-connections'
import { SourceConnectorError } from '@/application/platform/ports/source-connector'
import type { RequestContext } from '@/application/platform/request-context'
import { CreateBillingConnection } from '@/application/platform/use-cases/billing/billing-connections'
import { ConfirmBillingImport } from '@/application/platform/use-cases/billing/confirm-billing-import'
import { SyncBillingRecords } from '@/application/platform/use-cases/billing/sync-billing-records'
import type { Actor } from '@/domain/platform/access/authorize'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { billingRow } from '@/infrastructure/billing/billing-api-support'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { CryptoIdGenerator } from '@/infrastructure/system/system-services'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { ORG_ID, SECOND_USER_ID, USER_ID, seedPlatformIdentity } from '../../../support/platform-db'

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
  requestId: 'request-sync',
  now: NOW,
})

let liveSync = true
const REGISTRY: BillingConnectionRegistry = {
  find: (alias) =>
    alias === 'acme-openai'
      ? {
          alias,
          organizationId: ORG_ID,
          provider: 'openai',
          externalAccountId: 'org-acme',
          allowedDimensions: ['project_id', 'line_item'],
          credentialConfigured: true,
        }
      : null,
  liveSyncAllowed: () => liveSync,
}

/** 요청마다 정해진 쪽을 반환하는 시험용 커넥터다. 오류를 넣으면 그 쪽에서 실패한다. */
class FakeConnector implements BillingApiConnector {
  requests: BillingApiRequest[] = []
  constructor(private readonly pages: readonly (BillingApiPage | Error)[]) {}
  async fetchPage(request: BillingApiRequest): Promise<BillingApiPage> {
    this.requests.push(request)
    const page = this.pages[this.requests.length - 1]
    if (page === undefined) throw new Error('예상하지 않은 요청이다.')
    if (page instanceof Error) throw page
    return page
  }
}

const costRow = (index: number, day: string, next: string, amount: string) =>
  billingRow(index, {
    externalAccountId: 'org-acme',
    periodStart: day,
    periodEnd: next,
    recordKind: 'cost',
    sourceRecordId: `${day}|proj_alpha|input`,
    costKind: 'reported_cost',
    component: 'charge',
    amount,
    currency: 'USD',
    externalProjectId: 'proj_alpha',
  })
const page = (
  rows: BillingApiPage['rows'],
  nextPage: string | null,
  text: string,
): BillingApiPage => ({
  evidenceUrl: 'https://api.openai.com/v1/organization/costs',
  bytes: new TextEncoder().encode(text),
  observedAt: NOW,
  metadata: { contentType: 'application/json' },
  rows,
  nextPage,
})
const PAGE_1 = page([costRow(1, '2026-09-28', '2026-09-29', '1.25')], 'next-1', '{"page":1}')
const PAGE_2 = page([costRow(1, '2026-09-29', '2026-09-30', '2.5')], null, '{"page":2}')

async function rejected(promise: Promise<unknown>) {
  try {
    await promise
  } catch (cause) {
    const error = cause as { code: string; fieldErrors?: { code: string }[]; details?: unknown }
    return {
      codes: [error.code, ...(error.fieldErrors ?? []).map(({ code }) => code)],
      details: error.details,
    }
  }
  throw new Error('요청이 거부되지 않았다.')
}

describe('청구 API 동기화(2C 7-6, UC34)', () => {
  let database: TestDatabase
  let unitOfWork: DrizzleUnitOfWork
  let connectionId: string

  const sync = (connector: BillingApiConnector) =>
    new SyncBillingRecords({
      unitOfWork,
      registry: REGISTRY,
      connectors: { openai: connector, anthropic: connector },
      ids: new CryptoIdGenerator(),
      hasher: new Sha256Hasher(),
    })
  const range = {
    start: '2026-09-28',
    end: '2026-09-30',
    recordKind: 'cost' as const,
    expectedVersion: 1,
  }
  const count = async (table: string) =>
    Number(
      (await database.client.query<{ c: string }>(`select count(*) as c from ${table}`)).rows[0]!.c,
    )

  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
    unitOfWork = new DrizzleUnitOfWork(database.db)
    liveSync = true
    connectionId = (
      await new CreateBillingConnection({
        unitOfWork,
        registry: REGISTRY,
        ids: new CryptoIdGenerator(),
      }).execute(context(), ORG_ID, {
        alias: 'acme-openai',
        externalAccountId: 'org-acme',
        allowedDimensions: ['project_id'],
      })
    ).id
  })
  afterEach(async () => database.close())

  it('모든 쪽을 트랜잭션 밖에서 읽은 뒤 쪽별 원문과 API 미리보기 배치를 저장하고, 확정 전에는 현재 실적을 바꾸지 않는다', async () => {
    // Arrange
    const connector = new FakeConnector([PAGE_1, PAGE_2])

    // Act
    const detail = await sync(connector).execute(context(), connectionId, range)
    const confirmed = await new ConfirmBillingImport(unitOfWork).execute(
      context(),
      detail.import.id,
      {
        fileHash: detail.import.fileHash,
        expectedCurrentImportIds: [],
      },
    )

    // Assert
    expect(
      connector.requests.map(({ page, dimensions, start, end }) => [page, dimensions, start, end]),
    ).toEqual([
      [null, ['project_id'], '2026-09-28', '2026-09-30'],
      ['next-1', ['project_id'], '2026-09-28', '2026-09-30'],
    ])
    expect(detail.import).toMatchObject({
      sourceKind: 'api',
      status: 'previewed',
      provider: 'openai',
      externalAccountId: 'org-acme',
      periodStart: '2026-09-28',
      periodEnd: '2026-09-30',
      rowCount: 2,
      errorCount: 0,
      totals: { costs: [{ component: 'charge', currency: 'USD', amount: '3.75' }], usage: [] },
    })
    expect(await count('source_evidence')).toBe(2)
    expect(confirmed.import.status).toBe('confirmed')
    const connection = await database.client.query<{
      last_success_at: Date | null
      last_error_code: string | null
    }>('select last_success_at, last_error_code from billing_connections')
    expect(connection.rows[0]).toEqual({ last_success_at: NOW, last_error_code: null })
    const audit = await database.client.query<{ details: Record<string, unknown> }>(
      "select details from audit_events where action='billing.sync_completed'",
    )
    expect(audit.rows[0]?.details).toMatchObject({ pages: 2, rows: 2, recordKind: 'cost' })
  })

  it('같은 원문을 다시 동기화하면 기존 배치를 반환하고, 중간 쪽이 실패하면 아무것도 저장하지 않고 연결에 오류를 기록한다', async () => {
    // Arrange
    await sync(new FakeConnector([PAGE_1, PAGE_2])).execute(context(), connectionId, range)

    // Act
    const again = await sync(new FakeConnector([PAGE_1, PAGE_2])).execute(
      context(),
      connectionId,
      range,
    )
    const failure = await rejected(
      sync(
        new FakeConnector([
          PAGE_1,
          new SourceConnectorError('SOURCE_RATE_LIMITED', '요청 한도', true),
        ]),
      ).execute(context(), connectionId, { ...range, start: '2026-09-20' }),
    )

    // Assert
    expect(again.duplicate).toBe(true)
    expect(await count('billing_imports')).toBe(1)
    expect(failure).toEqual({
      codes: ['BILLING_SOURCE_UNAVAILABLE'],
      details: { sourceCode: 'SOURCE_RATE_LIMITED', retryable: true },
    })
    const connection = await database.client.query<{ last_error_code: string | null }>(
      'select last_error_code from billing_connections',
    )
    expect(connection.rows[0]?.last_error_code).toBe('SOURCE_RATE_LIMITED')
  })

  it('31일을 넘는 기간·미래 종료일·버전 불일치·꺼진 연결·미리보기 배포·권한 없는 구성원은 수집하지 않는다', async () => {
    // Arrange
    const connector = new FakeConnector([])
    const disabledId = connectionId

    // Act
    const tooLong = await rejected(
      sync(connector).execute(context(), connectionId, {
        ...range,
        start: '2026-08-01',
        end: '2026-09-02',
      }),
    )
    const future = await rejected(
      sync(connector).execute(context(), connectionId, { ...range, end: '2026-10-03' }),
    )
    const stale = await rejected(
      sync(connector).execute(context(), connectionId, { ...range, expectedVersion: 2 }),
    )
    const editor = await rejected(sync(connector).execute(context(EDITOR), connectionId, range))
    liveSync = false
    const preview = await rejected(sync(connector).execute(context(), connectionId, range))
    liveSync = true
    await database.client.query('update billing_connections set enabled=false, version=2')
    const disabled = await rejected(
      sync(connector).execute(context(), disabledId, { ...range, expectedVersion: 2 }),
    )

    // Assert
    expect(tooLong.codes).toEqual(['VALIDATION_FAILED', 'RANGE_TOO_LONG'])
    expect(future.codes).toEqual(['VALIDATION_FAILED', 'FUTURE_DATE'])
    expect(stale.codes).toEqual(['BILLING_CONNECTION_CONFLICT'])
    expect(editor.codes).toEqual(['FORBIDDEN'])
    expect(preview.codes).toEqual(['PLATFORM_NOT_CONFIGURED'])
    expect(disabled.codes).toEqual(['VALIDATION_FAILED', 'CONNECTION_DISABLED'])
    expect(connector.requests).toEqual([])
  })
})
