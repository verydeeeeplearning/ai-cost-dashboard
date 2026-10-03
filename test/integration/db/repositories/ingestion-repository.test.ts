import { createHash, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CandidateRecord, NewEvidence } from '@/application/platform/ports/ingestion'
import { DrizzleIngestionRepository } from '@/infrastructure/db/repositories/ingestion-repository'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { ORG_ID, USER_ID, seedPlatformIdentity } from '../../../support/platform-db'

const PUBLIC = { kind: 'public' } as const
const sha256 = (value: Uint8Array | string) => createHash('sha256').update(value).digest('hex')

describe('수집 저장소', () => {
  let database: TestDatabase
  let sourceId: string

  beforeEach(async () => {
    database = await createTestDatabase()
    await seedPlatformIdentity(database)
    sourceId = randomUUID()
    await database.client.query(
      `insert into catalog_sources (id,kind,scope_key,connector_type,parser_version,enabled,freshness_hours)
       values ($1,'price','public','manual_upload','price-file/1',true,24)`,
      [sourceId],
    )
  })
  afterEach(async () => database.close())

  const newRun = (id = randomUUID(), dedupKey = 'upload:' + id) => ({
    id,
    sourceId,
    scope: PUBLIC,
    trigger: 'manual_import' as const,
    dedupKey,
    parserVersion: 'price-file/1',
    status: 'running' as const,
    pageCount: 0,
    recordCount: 0,
    lastErrorCode: null,
    requestId: 'request-1',
    createdBy: USER_ID,
  })
  const newEvidence = (runId: string, text = 'provider,rate\nA,1\n'): NewEvidence => {
    const bytes = new TextEncoder().encode(text)
    return {
      id: randomUUID(),
      sourceId,
      runId,
      scope: PUBLIC,
      sourceUrl: 'upload:prices.csv',
      pageIndex: 0,
      rawHash: sha256(bytes),
      byteLength: bytes.byteLength,
      contentType: 'text/csv',
      observedAt: new Date('2026-09-30T00:00:00.000Z'),
      parserVersion: 'price-file/1',
      bytes,
      safeResponseMetadata: {},
    }
  }
  const newCandidate = (
    runId: string,
    evidenceId: string,
    logicalKey: string,
  ): Omit<CandidateRecord, 'state'> => ({
    id: randomUUID(),
    sourceId,
    runId,
    evidenceId,
    scope: PUBLIC,
    kind: 'price',
    logicalKey,
    contentHash: sha256(logicalKey),
    payload: { rate: '1' },
    issues: [{ code: 'ZERO_PRICE_UNVERIFIED', severity: 'warning', field: 'rate' }],
    rowLocation: '행 2',
  })

  it('등록한 출처를 범위와 함께 읽고, 비밀 값이나 요청 주소는 반환하지 않는다', async () => {
    // Act
    const source = await new DrizzleIngestionRepository(database.db).findSource(sourceId)

    // Assert
    expect(source).toEqual({
      id: sourceId,
      kind: 'price',
      scope: PUBLIC,
      connectorType: 'manual_upload',
      parserVersion: 'price-file/1',
      enabled: true,
      autoPublish: false,
    })
  })

  it('원문 근거와 후보를 같은 실행에 저장하고, 같은 원문과 후보는 기존 행을 반환한다', async () => {
    // Arrange
    const repository = new DrizzleIngestionRepository(database.db)
    const run = newRun()
    await repository.insertRun(run)

    // Act
    const evidence = await repository.addEvidence(newEvidence(run.id))
    const repeated = await repository.addEvidence(newEvidence(run.id))
    const first = await repository.addCandidates([newCandidate(run.id, evidence.id, 'a:input')])
    const second = await repository.addCandidates([
      newCandidate(run.id, evidence.id, 'a:input'),
      newCandidate(run.id, evidence.id, 'b:input'),
    ])

    // Assert
    expect(repeated.id).toBe(evidence.id)
    expect(evidence).not.toHaveProperty('bytes')
    expect(second[0]!.id).toBe(first[0]!.id)
    expect(second[1]).toMatchObject({ logicalKey: 'b:input', state: 'pending' })
    expect(second[0]!.issues).toEqual([
      { code: 'ZERO_PRICE_UNVERIFIED', severity: 'warning', field: 'rate' },
    ])
    expect((await repository.listCandidates(run.id)).map((item) => item.logicalKey)).toEqual([
      'a:input',
      'b:input',
    ])
    expect(
      (await repository.findCandidates([first[0]!.id, randomUUID()])).map((item) => item.id),
    ).toEqual([first[0]!.id])
  })

  it('후보 501개의 저장은 제한한 묶음으로 수행하고 충돌 상태·입력 순서·묶음 사이 중복을 보존한다', async () => {
    const repository = new DrizzleIngestionRepository(database.db)
    const run = newRun()
    await repository.insertRun(run)
    const evidence = await repository.addEvidence(newEvidence(run.id))
    const existing = newCandidate(run.id, evidence.id, 'existing')
    await repository.addCandidates([existing])
    await database.client.query("update staged_records set state='rejected' where id=$1", [
      existing.id,
    ])
    const candidates = Array.from({ length: 501 }, (_, index) =>
      newCandidate(run.id, evidence.id, `item-${index}`),
    )
    candidates[249] = { ...candidates[1]!, id: randomUUID() }
    candidates[250] = { ...candidates[0]!, id: randomUUID() }
    candidates[500] = { ...existing, id: randomUUID() }
    const execute = vi.spyOn(database.db, 'execute')
    const stored = await repository.addCandidates(candidates)
    expect(execute.mock.calls.length).toBeLessThanOrEqual(4)
    execute.mockRestore()
    expect(stored.map((row) => row.logicalKey)).toEqual(candidates.map((row) => row.logicalKey))
    expect(stored[250]).toEqual(stored[0])
    expect(stored[249]).toEqual(stored[1])
    expect(stored[500]).toMatchObject({ id: existing.id, state: 'rejected' })
    expect(await repository.listCandidates(run.id)).toHaveLength(499)
    const emptyExecute = vi.spyOn(database.db, 'execute')
    expect(await repository.addCandidates([])).toEqual([])
    expect(emptyExecute).not.toHaveBeenCalled()
    emptyExecute.mockRestore()
  })

  it('다음 후보 묶음의 저장이 실패하면 같은 작업 단위의 앞선 후보도 남기지 않는다', async () => {
    const repository = new DrizzleIngestionRepository(database.db)
    const run = newRun()
    await repository.insertRun(run)
    const evidence = await repository.addEvidence(newEvidence(run.id))
    const candidates = Array.from({ length: 501 }, (_, index) =>
      newCandidate(run.id, evidence.id, `atomic-${index}`),
    )
    candidates[500] = { ...candidates[500]!, evidenceId: randomUUID() }
    await expect(
      new DrizzleUnitOfWork(database.db).run((tx) => tx.ingestion.addCandidates(candidates)),
    ).rejects.toThrow()
    expect(await repository.listCandidates(run.id)).toEqual([])
  })

  it('발행 검토에서 안전한 원문 메타데이터와 연속 페이지를 다시 읽는다', async () => {
    const repository = new DrizzleIngestionRepository(database.db),
      run = newRun()
    await repository.insertRun(run)
    const value = {
      ...newEvidence(run.id),
      safeResponseMetadata: { status: 200, etag: 'fixture-1' },
    }
    await repository.addEvidence(value)
    expect(await repository.listEvidence(run.id)).toEqual([
      expect.objectContaining({
        runId: run.id,
        pageIndex: 0,
        safeResponseMetadata: value.safeResponseMetadata,
      }),
    ])
  })

  it('후보 목록은 행 번호의 숫자 순서로 반환하고, 같은 행은 논리 키 순서로 정렬한다', async () => {
    // Arrange
    const repository = new DrizzleIngestionRepository(database.db)
    const run = newRun()
    await repository.insertRun(run)
    const evidence = await repository.addEvidence(newEvidence(run.id))
    const at = (key: string, rowLocation: string) => ({
      ...newCandidate(run.id, evidence.id, key),
      rowLocation,
    })

    // Act
    await repository.addCandidates([at('c', '행 10'), at('b', '행 2'), at('a', '행 2')])
    const listed = await repository.listCandidates(run.id)

    // Assert
    expect(listed.map((item) => `${item.rowLocation}:${item.logicalKey}`)).toEqual([
      '행 2:a',
      '행 2:b',
      '행 10:c',
    ])
  })

  it('실행을 완료하면 상태·개수·완료 시각을 기록하고, 같은 중복 키의 실행을 찾는다', async () => {
    // Arrange
    const repository = new DrizzleIngestionRepository(database.db)
    const run = newRun(randomUUID(), 'upload:' + 'c'.repeat(64))
    await repository.insertRun(run)

    // Act
    await repository.finishRun(run.id, {
      status: 'completed',
      pageCount: 1,
      recordCount: 2,
      lastErrorCode: null,
      finishedAt: new Date('2026-09-30T00:01:00.000Z'),
    })

    // Assert
    expect(await repository.findRunByDedupKey('upload:' + 'c'.repeat(64))).toMatchObject({
      id: run.id,
      status: 'completed',
      pageCount: 1,
      recordCount: 2,
      finishedAt: new Date('2026-09-30T00:01:00.000Z'),
    })
  })

  it('작업 단위 안에서 후보 저장이 실패하면 실행과 원문 근거도 저장하지 않는다', async () => {
    // Arrange
    const run = newRun()
    const otherOrgCandidate = {
      ...newCandidate(run.id, randomUUID(), 'a:input'),
      scope: { kind: 'organization', organizationId: ORG_ID } as const,
    }

    // Act
    const attempt = new DrizzleUnitOfWork(database.db).run(async (tx) => {
      await tx.ingestion.insertRun(run)
      const evidence = await tx.ingestion.addEvidence(newEvidence(run.id))
      await tx.ingestion.addCandidates([{ ...otherOrgCandidate, evidenceId: evidence.id }])
    })

    // Assert
    await expect(attempt).rejects.toBeDefined()
    const runs = await database.client.query('select id from ingestion_runs')
    const evidence = await database.client.query('select id from source_evidence')
    expect(runs.rows).toHaveLength(0)
    expect(evidence.rows).toHaveLength(0)
  })
})
