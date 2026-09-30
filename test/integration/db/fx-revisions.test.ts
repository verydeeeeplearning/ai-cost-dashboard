import { createHash, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { NewFxRevision } from '@/application/platform/ports/fx-revisions'
import { DrizzleFxRevisionStore } from '@/infrastructure/db/repositories/fx-revision-store'
import { DrizzleIngestionRepository } from '@/infrastructure/db/repositories/ingestion-repository'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import { USER_ID, seedPlatformIdentity } from '../../support/platform-db'

const PUBLIC = { kind: 'public' } as const
const T0 = new Date('2026-10-01T00:05:00.000Z')

describe('검증한 참고 fx 개정의 저장(2C 6-1)', () => {
  let database: TestDatabase
  let store: DrizzleFxRevisionStore
  let evidenceId: string

  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
    store = new DrizzleFxRevisionStore(database.db)
    const ingestion = new DrizzleIngestionRepository(database.db)
    const sourceId = randomUUID()
    const runId = randomUUID()
    await database.client.query(
      `insert into catalog_sources (id,kind,scope_key,connector_type,parser_version,enabled,freshness_hours)
       values ($1,'fx','public','frankfurter-ecb-rates','frankfurter-ecb/1',true,24)`,
      [sourceId],
    )
    await ingestion.insertRun({
      id: runId,
      sourceId,
      scope: PUBLIC,
      trigger: 'schedule',
      dedupKey: 'schedule:' + runId,
      parserVersion: 'frankfurter-ecb/1',
      status: 'pending',
      pageCount: 0,
      recordCount: 0,
      lastErrorCode: null,
      requestId: 'request-1',
      createdBy: null,
    })
    const bytes = new TextEncoder().encode('[]')
    evidenceId = (
      await ingestion.addEvidence({
        id: randomUUID(),
        sourceId,
        runId,
        scope: PUBLIC,
        sourceUrl: 'https://api.frankfurter.dev/v2/rates',
        pageIndex: 0,
        rawHash: createHash('sha256').update(bytes).digest('hex'),
        byteLength: bytes.byteLength,
        contentType: 'application/json',
        observedAt: T0,
        parserVersion: 'frankfurter-ecb/1',
        bytes,
        safeResponseMetadata: { status: 200 },
      })
    ).id
  })
  afterEach(async () => database.close())

  const revision = (rate: string, createdBy: NewFxRevision['createdBy']): NewFxRevision => ({
    id: randomUUID(),
    scope: PUBLIC,
    logicalKey: 'fx:USD:KRW',
    payload: { from: 'USD', to: 'KRW', rate, asOf: '2026-09-30', provider: 'ECB' },
    contentHash: createHash('sha256').update(rate).digest('hex'),
    evidenceIds: [evidenceId],
    createdBy,
    createdAt: T0,
  })

  it('개정과 원문 근거 연결을 저장하고, 같은 범위·논리 키·내용의 개정은 다시 저장하지 않는다', async () => {
    // Arrange
    const first = revision('1355.4', { kind: 'system', source: 'catalog_cron' })

    // Act
    const created = await store.addVerified([
      first,
      revision('1355.5', { kind: 'user', userId: USER_ID }),
    ])
    const repeated = await store.addVerified([{ ...first, id: randomUUID() }])

    // Assert
    expect(created).toBe(2)
    expect(repeated).toBe(0)
    const rows = await database.client.query(
      `select r.kind, r.logical_key, r.payload, r.created_by, r.created_by_source, e.evidence_id
       from reference_revisions r join reference_revision_evidence e on e.revision_id = r.id
       where r.kind = 'fx' order by r.payload->>'rate'`,
    )
    expect(rows.rows).toEqual([
      {
        kind: 'fx',
        logical_key: 'fx:USD:KRW',
        payload: { from: 'USD', to: 'KRW', rate: '1355.4', asOf: '2026-09-30', provider: 'ECB' },
        created_by: null,
        created_by_source: 'catalog_cron',
        evidence_id: evidenceId,
      },
      expect.objectContaining({ created_by: USER_ID, created_by_source: null }),
    ])
  })

  it('저장한 fx 개정은 기존 발행 검증과 같은 원문 형식(from, to, rate)을 가진다', async () => {
    // Act
    await store.addVerified([revision('1355.4', { kind: 'system', source: 'catalog_cron' })])

    // Assert
    const row = await database.client.query(
      `select payload->>'from' as "from", payload->>'to' as "to", payload->>'rate' as rate
       from reference_revisions where kind = 'fx'`,
    )
    expect(row.rows[0]).toEqual({ from: 'USD', to: 'KRW', rate: '1355.4' })
  })
})
