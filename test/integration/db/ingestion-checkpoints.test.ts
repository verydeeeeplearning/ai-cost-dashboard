import { createHash, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { NewEvidence } from '@/application/platform/ports/ingestion'
import { DrizzleIngestionRepository } from '@/infrastructure/db/repositories/ingestion-repository'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import { USER_ID, seedPlatformIdentity } from '../../support/platform-db'

const PUBLIC = { kind: 'public' } as const
const T0 = new Date('2026-09-30T00:00:00.000Z')
const at = (seconds: number) => new Date(T0.getTime() + seconds * 1000)
const lease = (seconds: number, token: string = randomUUID()) => ({ token, until: at(seconds) })

describe('수집 실행의 lease와 페이지 체크포인트(2C 4-5)', () => {
  let database: TestDatabase
  let repository: DrizzleIngestionRepository
  let sourceId: string
  let runId: string

  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
    repository = new DrizzleIngestionRepository(database.db)
    sourceId = randomUUID()
    runId = randomUUID()
    await database.client.query(
      `insert into catalog_sources (id,kind,scope_key,connector_type,parser_version,enabled,freshness_hours)
       values ($1,'price','public','azure-retail-prices','azure-retail-prices/1',true,24)`,
      [sourceId],
    )
    await repository.insertRun({
      id: runId,
      sourceId,
      scope: PUBLIC,
      trigger: 'manual',
      dedupKey: 'manual:' + runId,
      parserVersion: 'azure-retail-prices/1',
      status: 'pending',
      pageCount: 0,
      recordCount: 0,
      lastErrorCode: null,
      requestId: 'request-1',
      createdBy: USER_ID,
    })
  })
  afterEach(async () => database.close())

  it('models.dev 모델 JSON의 8MiB 한도만 허용하고 다른 출처·주소·MIME에는 5MiB 한도를 유지한다', async () => {
    const original = { sourceId, runId }
    const run = (await repository.findRun(runId))!
    sourceId = randomUUID()
    runId = randomUUID()
    await database.client.query(
      `insert into catalog_sources (id,kind,scope_key,connector_type,parser_version,enabled,freshness_hours)
      values ($1,'model','public','models-dev-api','models-dev-models/1',true,24)`,
      [sourceId],
    )
    await repository.insertRun({
      ...run,
      id: runId,
      sourceId,
      parserVersion: 'models-dev-models/1',
      dedupKey: 'manual:' + runId,
    })
    const bytes = new TextEncoder().encode(JSON.stringify({ padding: 'x'.repeat(5 * 1024 * 1024) }))
    const input = {
      ...evidence(0),
      parserVersion: 'models-dev-models/1',
      sourceUrl: 'https://models.dev/api.json',
      contentType: 'application/json' as const,
      bytes,
      byteLength: bytes.byteLength,
      rawHash: createHash('sha256').update(bytes).digest('hex'),
    }
    const added = await repository.addEvidence(input).catch(() => null)
    expect(added).not.toBeNull()
    if (added === null) return
    expect(
      (
        await database.client.query(
          'select byte_length,raw_hash from source_evidence where id=$1',
          [added.id],
        )
      ).rows,
    ).toEqual([{ byte_length: bytes.byteLength, raw_hash: input.rawHash }])
    for (const override of [
      { sourceUrl: 'https://models.dev/other.json' },
      { contentType: 'text/plain' as const },
      { bytes: new Uint8Array(8 * 1024 * 1024 + 1) },
    ]) {
      const value = { ...input, ...override, id: randomUUID(), pageIndex: 1 }
      const normalized = {
        ...value,
        byteLength: value.bytes.byteLength,
        rawHash: createHash('sha256').update(value.bytes).digest('hex'),
      }
      expect(
        await repository
          .addEvidence(normalized)
          .catch((error: { cause?: { code?: string } }) => error.cause?.code),
      ).toBe('23514')
    }
    expect(
      await repository
        .addEvidence({ ...input, ...original, id: randomUUID(), pageIndex: 1 })
        .catch((error: { cause?: { code?: string } }) => error.cause?.code),
    ).toBe('23514')
  })

  const evidence = (pageIndex: number): NewEvidence => {
    const bytes = new TextEncoder().encode(`{"page":${pageIndex}}`)
    return {
      id: randomUUID(),
      sourceId,
      runId,
      scope: PUBLIC,
      sourceUrl: 'https://prices.azure.com/api/retail/prices',
      pageIndex,
      rawHash: createHash('sha256').update(bytes).digest('hex'),
      byteLength: bytes.byteLength,
      contentType: 'application/json',
      observedAt: T0,
      parserVersion: 'azure-retail-prices/1',
      bytes,
      safeResponseMetadata: { status: 200 },
    }
  }
  const row = async () =>
    (
      await database.client.query(
        'select status,cursor,page_count,attempt_count,lease_token,finished_at from ingestion_runs where id=$1',
        [runId],
      )
    ).rows[0] as Record<string, unknown>

  it('대기 실행의 lease를 얻으면 running으로 바꾸고, 유효한 lease가 있는 동안 다른 요청은 lease를 얻지 못한다', async () => {
    // Arrange
    const first = lease(60)

    // Act
    const checkpoint = await repository.acquireLease(runId, first, T0)
    const competing = await repository.acquireLease(runId, lease(90), at(30))
    const afterExpiry = await repository.acquireLease(runId, lease(120), at(60))

    // Assert
    expect(checkpoint).toEqual({ cursor: null, pageCount: 0, recordCount: 0 })
    expect(competing).toBeNull()
    expect(afterExpiry).toEqual({ cursor: null, pageCount: 0, recordCount: 0 })
    expect(await row()).toMatchObject({ status: 'running', attempt_count: 2 })
  })

  it('같은 lease만 페이지 체크포인트를 저장하고 lease를 연장하며, 만료했거나 다른 lease는 저장하지 못한다', async () => {
    // Arrange
    const current = lease(60)
    await repository.acquireLease(runId, current, T0)

    // Act
    const saved = await repository.commitCheckpoint(
      runId,
      { token: current.token, until: at(90) },
      {
        cursor: 'https://prices.azure.com/api/retail/prices?$skip=1000',
        pageCount: 1,
        recordCount: 7,
      },
      at(30),
    )
    const other = await repository.commitCheckpoint(
      runId,
      lease(120),
      { cursor: 'x', pageCount: 2, recordCount: 8 },
      at(40),
    )
    const expired = await repository.commitCheckpoint(
      runId,
      { token: current.token, until: at(200) },
      { cursor: 'y', pageCount: 2, recordCount: 8 },
      at(90),
    )

    // Assert
    expect([saved, other, expired]).toEqual([true, false, false])
    expect(await row()).toMatchObject({
      cursor: 'https://prices.azure.com/api/retail/prices?$skip=1000',
      page_count: 1,
    })
    expect(await repository.acquireLease(runId, lease(200), at(90))).toEqual({
      cursor: 'https://prices.azure.com/api/retail/prices?$skip=1000',
      pageCount: 1,
      recordCount: 7,
    })
  })

  it('페이지의 원문 저장이 실패하면 같은 트랜잭션의 체크포인트도 되돌린다', async () => {
    // Arrange
    const current = lease(60)
    await repository.acquireLease(runId, current, T0)
    const unitOfWork = new DrizzleUnitOfWork(database.db)

    // Act
    const attempt = unitOfWork.run(async (tx) => {
      await tx.ingestion.commitCheckpoint(
        runId,
        current,
        { cursor: 'next', pageCount: 1, recordCount: 1 },
        at(10),
      )
      await tx.ingestion.addEvidence({ ...evidence(0), rawHash: 'not-a-hash' })
    })

    // Assert
    await expect(attempt).rejects.toBeDefined()
    expect(await row()).toMatchObject({ cursor: null, page_count: 0 })
    const stored = await database.client.query('select id from source_evidence')
    expect(stored.rows).toHaveLength(0)
  })

  it('다른 lease의 종료 요청은 거부하고, 같은 lease의 종료는 lease를 지우며, 완료한 실행은 다시 lease를 얻지 못한다', async () => {
    // Arrange
    const current = lease(60)
    await repository.acquireLease(runId, current, T0)
    const result = {
      status: 'completed' as const,
      pageCount: 1,
      recordCount: 1,
      lastErrorCode: null,
      finishedAt: at(20),
    }

    // Act
    const denied = await repository.finishRun(runId, { ...result, leaseToken: randomUUID() })
    const finished = await repository.finishRun(runId, { ...result, leaseToken: current.token })
    const again = await repository.acquireLease(runId, lease(300), at(200))

    // Assert
    expect([denied, finished]).toEqual([false, true])
    expect(again).toBeNull()
    expect(await row()).toMatchObject({ status: 'completed', lease_token: null })
  })

  it('partial 실행을 재개하면 완료 시각을 지우고 running으로 바꾸며, 저장한 커서를 반환한다', async () => {
    // Arrange
    const current = lease(60)
    await repository.acquireLease(runId, current, T0)
    await repository.commitCheckpoint(
      runId,
      current,
      { cursor: 'page-2', pageCount: 1, recordCount: 3 },
      at(10),
    )
    await repository.finishRun(runId, {
      status: 'partial',
      pageCount: 1,
      recordCount: 3,
      lastErrorCode: 'TIME_BUDGET_EXCEEDED',
      finishedAt: at(20),
      leaseToken: current.token,
    })

    // Act
    const resumed = await repository.acquireLease(runId, lease(120), at(30))

    // Assert
    expect(resumed).toEqual({ cursor: 'page-2', pageCount: 1, recordCount: 3 })
    expect(await row()).toMatchObject({ status: 'running', finished_at: null })
  })

  it('출처 목록은 마지막 실행의 페이지 수, 오류 코드, 차단 문제가 있는 보류 후보 수를 반환한다', async () => {
    // Arrange
    const current = lease(60)
    await repository.acquireLease(runId, current, T0)
    const stored = await repository.addEvidence(evidence(0))
    const candidate = (key: string, severity: 'blocking' | 'warning' | null) => ({
      id: randomUUID(),
      sourceId,
      runId,
      evidenceId: stored.id,
      scope: PUBLIC,
      kind: 'price' as const,
      logicalKey: key,
      contentHash: createHash('sha256').update(key).digest('hex'),
      payload: { rate: '1' },
      issues: severity === null ? [] : [{ code: 'SOURCE_UNIT_CHANGED', severity, field: 'rate' }],
      rowLocation: `Items[${key.length}]`,
    })
    await repository.addCandidates([
      candidate('a', 'blocking'),
      candidate('bb', 'warning'),
      candidate('ccc', null),
    ])
    await repository.finishRun(runId, {
      status: 'partial',
      pageCount: 3,
      recordCount: 3,
      lastErrorCode: 'TIME_BUDGET_EXCEEDED',
      finishedAt: at(20),
      leaseToken: current.token,
    })

    // Act
    const [source] = await repository.listSources(PUBLIC)

    // Assert
    expect(source!.lastRun).toMatchObject({
      id: runId,
      status: 'partial',
      pageCount: 3,
      recordCount: 3,
      heldCount: 1,
      lastErrorCode: 'TIME_BUDGET_EXCEEDED',
    })
  })

  it('후보는 원문 페이지 순서와 행 위치의 첫 숫자로 정렬하고, 숫자가 긴 행 위치도 조회할 수 있다', async () => {
    // Arrange
    const first = await repository.addEvidence(evidence(0))
    const second = await repository.addEvidence(evidence(1))
    const candidate = (evidenceId: string, rowLocation: string) => ({
      id: randomUUID(),
      sourceId,
      runId,
      evidenceId,
      scope: PUBLIC,
      kind: 'price' as const,
      logicalKey: rowLocation,
      contentHash: createHash('sha256').update(rowLocation).digest('hex'),
      payload: { rate: '1' },
      issues: [],
      rowLocation,
    })
    await repository.addCandidates([
      candidate(second.id, 'Items[0]'),
      candidate(first.id, 'Items[10]'),
      candidate(first.id, 'Items[2]'),
      candidate(
        first.id,
        'p5.48xlarge@ap-northeast-2[0].4NA7Y494T4.JRTCKXETXF.6YS6EN2CT7.2026093012345678',
      ),
    ])

    // Act
    const rows = await repository.listCandidates(runId)

    // Assert
    expect(rows.map((row) => row.rowLocation)).toEqual([
      'Items[2]',
      'p5.48xlarge@ap-northeast-2[0].4NA7Y494T4.JRTCKXETXF.6YS6EN2CT7.2026093012345678',
      'Items[10]',
      'Items[0]',
    ])
  })
})
