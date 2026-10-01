import { createHash, randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { DrizzleModelPerformancePublicationStore } from '@/infrastructure/db/repositories/model-performance-publication-store'
import { DrizzleIngestionRepository } from '@/infrastructure/db/repositories/ingestion-repository'
import { DbEvidenceStore } from '@/infrastructure/db/repositories/db-evidence-store'
import { DrizzleUnitOfWork } from '@/infrastructure/db/unit-of-work'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createProjectHttpFixture } from '../../support/project-http'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../support/platform-db'
import { seedPlatformIdentity } from '../../support/platform-db'
import { seedEvidence } from '../../support/publication-db'

describe('성능 전용 발행과 현재 포인터의 DB 계약', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
  })
  afterEach(async () => f?.database.close())

  async function source(scopeKey = 'public') {
    const id = randomUUID()
    const organizationId = scopeKey === 'public' ? null : scopeKey.slice(4)
    await f.database.client.query(
      `insert into catalog_sources (id,kind,scope_key,organization_id,connector_type,parser_version,enabled,freshness_hours)
      values ($1,'model_performance',$2,$3,$4,'model-performance/2',false,24)`,
      [
        id,
        scopeKey,
        organizationId,
        scopeKey === 'public' ? 'epoch-model-performance' : 'artificial-analysis-free',
      ],
    )
    const runId = randomUUID()
    await f.database.client.query(
      `insert into ingestion_runs (id,source_id,scope_key,organization_id,trigger,dedup_key,parser_version,status,page_count,record_count,finished_at,request_id,created_by)
      values ($1,$2,$3,$4,'manual',$6,'model-performance/2','completed',1,1,now(),'performance-test',$5)`,
      [runId, id, scopeKey, organizationId, USER_ID, 'performance:' + runId],
    )
    return { sourceId: id, runId, scopeKey, organizationId }
  }

  async function publication(origin: Awaited<ReturnType<typeof source>>) {
    const evidenceId = randomUUID()
    const bytes = new TextEncoder().encode('{}')
    await f.database.client.query(
      `insert into source_evidence (id,source_id,run_id,scope_key,organization_id,source_url,page_index,raw_hash,raw_bytes,byte_length,content_type,observed_at,parser_version)
      values ($1,$2,$3,$4,$5,'https://epoch.ai/data/benchmark_data.zip',0,$6,$7,$8,'application/json',now(),'model-performance/2')`,
      [
        evidenceId,
        origin.sourceId,
        origin.runId,
        origin.scopeKey,
        origin.organizationId,
        createHash('sha256').update(bytes).digest('hex'),
        bytes,
        bytes.length,
      ],
    )
    const candidateId = randomUUID()
    await f.database.client.query(
      `insert into staged_records (id,source_id,run_id,evidence_id,scope_key,organization_id,kind,logical_key,content_hash,payload,issues,row_location)
      values ($1,$2,$3,$4,$5,$6,'model_performance','performance:test',$7,'{}'::jsonb,'[]'::jsonb,'model:1')`,
      [
        candidateId,
        origin.sourceId,
        origin.runId,
        evidenceId,
        origin.scopeKey,
        origin.organizationId,
        'a'.repeat(64),
      ],
    )
    const revisionId = randomUUID()
    await f.database.client.query(
      `insert into reference_revisions (id,scope,scope_key,organization_id,kind,logical_key,payload_version,payload,content_hash,evidence_ids,created_by)
      values ($1,$2,$3,$4,'model_performance',$8,2,'{}'::jsonb,$5,$6,$7)`,
      [
        revisionId,
        origin.organizationId === null ? 'public' : 'organization',
        origin.scopeKey,
        origin.organizationId,
        createHash('sha256').update('{}').digest('hex'),
        [evidenceId],
        USER_ID,
        'performance:' + origin.sourceId,
      ],
    )
    const id = randomUUID()
    const snapshotId = 'mperf-test-' + id
    await f.database.client.query(
      `insert into model_performance_publications (id,snapshot_id,scope_key,organization_id,source_id,revision_id,run_id,candidate_ids,validation_hash,reviewed_by,published_by)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10)`,
      [
        id,
        snapshotId,
        origin.scopeKey,
        origin.organizationId,
        origin.sourceId,
        revisionId,
        origin.runId,
        [candidateId],
        'c'.repeat(64),
        USER_ID,
      ],
    )
    return { id, snapshotId, revisionId, candidateId, evidenceId, ...origin }
  }

  it('공개 Epoch와 조직 AA의 포인터를 분리하고 가격 현재 포인터를 변경하지 않는다', async () => {
    const before = (await f.database.client.query('select * from catalog_release_heads')).rows
    const first = await publication(await source())
    const internal = await publication(await source('org:' + ORG_ID))
    for (const value of [first, internal])
      await f.database.client.query(
        `insert into model_performance_heads (scope_key,organization_id,source_id,current_publication_id,generation)
      values ($1,$2,$3,$4,1)`,
        [value.scopeKey, value.organizationId, value.sourceId, value.id],
      )
    expect(
      (await f.database.client.query('select * from model_performance_heads')).rows,
    ).toHaveLength(2)
    expect((await f.database.client.query('select * from catalog_release_heads')).rows).toEqual(
      before,
    )
    await expect(
      f.database.client.query(
        `insert into model_performance_heads (scope_key,organization_id,source_id,current_publication_id,generation)
      values ($1,$2,$3,$4,1)`,
        ['org:' + SECOND_ORG_ID, SECOND_ORG_ID, internal.sourceId, internal.id],
      ),
    ).rejects.toMatchObject({ code: '23503' })
  })

  it('현재 발행을 철회할 때 null 포인터와 증가한 generation을 저장하고 과거 원문을 유지한다', async () => {
    const first = await publication(await source())
    await f.database.client.query(
      `insert into model_performance_heads (scope_key,source_id,current_publication_id,generation) values ('public',$1,$2,1)`,
      [first.sourceId, first.id],
    )
    await f.database.client.transaction(async (tx) => {
      await tx.query(
        `insert into model_performance_withdrawals (publication_id,scope_key,source_id,withdrawn_by,reason) values ($1,'public',$2,$3,'잘못된 원문 철회')`,
        [first.id, first.sourceId, USER_ID],
      )
      await tx.query(
        `update model_performance_heads set current_publication_id=null,generation=generation+1 where scope_key='public' and source_id=$1`,
        [first.sourceId],
      )
    })
    expect(
      (
        await f.database.client.query(
          'select current_publication_id,generation from model_performance_heads',
        )
      ).rows,
    ).toEqual([{ current_publication_id: null, generation: 2 }])
    await expect(
      f.database.client.query(
        `update model_performance_heads set current_publication_id=$1,generation=generation+1 where source_id=$2`,
        [first.id, first.sourceId],
      ),
    ).rejects.toMatchObject({ code: '23514' })
    await expect(
      f.database.client.query('update model_performance_publications set validation_hash=$1', [
        'd'.repeat(64),
      ]),
    ).rejects.toMatchObject({ code: 'P0001' })
    expect(
      (
        await f.database.client.query('select id from reference_revisions where id=$1', [
          first.revisionId,
        ])
      ).rows,
    ).toHaveLength(1)
  })

  it('다른 출처의 발행을 현재 포인터로 사용하거나 같은 generation으로 갱신할 수 없다', async () => {
    const first = await publication(await source())
    const other = await publication(await source())
    await f.database.client.query(
      `insert into model_performance_heads (scope_key,source_id,current_publication_id,generation) values ('public',$1,$2,1)`,
      [first.sourceId, first.id],
    )
    await expect(
      f.database.client.query(
        'update model_performance_heads set current_publication_id=$1,generation=generation+1 where source_id=$2',
        [other.id, first.sourceId],
      ),
    ).rejects.toMatchObject({ code: '23503' })
    await expect(
      f.database.client.query(
        'update model_performance_heads set current_publication_id=null where source_id=$1',
        [first.sourceId],
      ),
    ).rejects.toMatchObject({ code: '23514' })
  })

  it('실제 저장소의 CAS가 오래된 기대 포인터를 거부하고 철회 후 null 상태와 과거 자료를 읽는다', async () => {
    const value = await publication(await source())
    const scope = { kind: 'public' as const }
    const store = new DrizzleModelPerformancePublicationStore(f.database.db)
    expect(await store.head(scope, value.sourceId)).toBeNull()
    await store.moveHead(scope, value.sourceId, value.id, null, USER_ID, new Date())
    expect(await store.head(scope, value.sourceId, true)).toEqual({
      publicationId: value.id,
      generation: 1,
    })
    await expect(
      store.moveHead(scope, value.sourceId, null, null, USER_ID, new Date()),
    ).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
    const record = await store.findSnapshot(scope, value.sourceId, value.snapshotId)
    expect(record).toMatchObject({
      id: value.id,
      revisionId: value.revisionId,
      payload: {},
      withdrawal: null,
    })
    expect(await store.find({ kind: 'organization', organizationId: ORG_ID }, value.id)).toBeNull()
    await new DrizzleUnitOfWork(f.database.db).run(async (tx) => {
      const transactional = tx.modelPerformance
      await transactional.withdraw(
        scope,
        value.id,
        value.sourceId,
        '성능 원문 철회',
        USER_ID,
        new Date(),
      )
      await transactional.moveHead(
        scope,
        value.sourceId,
        null,
        { publicationId: value.id, generation: 1 },
        USER_ID,
        new Date(),
      )
    })
    expect(await store.head(scope, value.sourceId)).toEqual({ publicationId: null, generation: 2 })
    expect(await store.find(scope, value.id)).toMatchObject({
      payload: {},
      withdrawal: { reason: '성능 원문 철회' },
    })
  })

  it('Epoch ZIP 원문을 5MiB 이하에서 해시 그대로 저장·재조회하고 다른 출처를 거부한다', async () => {
    const origin = await source()
    const bytes = new Uint8Array(readFileSync('test/support/epoch/benchmark-data-sample.zip'))
    const repo = new DrizzleIngestionRepository(f.database.db)
    const input = {
      id: randomUUID(),
      sourceId: origin.sourceId,
      runId: origin.runId,
      scope: { kind: 'public' as const },
      sourceUrl: 'https://epoch.ai/data/benchmark_data.zip',
      pageIndex: 0,
      rawHash: createHash('sha256').update(bytes).digest('hex'),
      byteLength: bytes.length,
      contentType: 'application/zip' as const,
      observedAt: new Date(),
      parserVersion: 'model-performance/2',
      bytes,
      safeResponseMetadata: { contentType: 'application/zip' },
    }
    const record = await repo.addEvidence(input)
    const read = await new DbEvidenceStore(f.database.db).readFile(record.id, [{ kind: 'public' }])
    expect(read).toMatchObject({
      evidence: { contentType: 'application/zip', rawHash: input.rawHash },
    })
    expect(read!.bytes).toEqual(bytes)
    const code = (error: unknown) => (error as { cause?: { code?: string } }).cause?.code
    await expect(
      repo
        .addEvidence({
          ...input,
          id: randomUUID(),
          pageIndex: 1,
          sourceUrl: 'https://example.com/benchmark.zip',
        })
        .catch(code),
    ).resolves.toBe('23514')
    const large = new Uint8Array(5 * 1024 * 1024 + 1)
    await expect(
      repo
        .addEvidence({
          ...input,
          id: randomUUID(),
          pageIndex: 1,
          bytes: large,
          byteLength: large.length,
          rawHash: createHash('sha256').update(large).digest('hex'),
        })
        .catch(code),
    ).resolves.toBe('23514')
  })

  it('저장소가 성능 개정·원문 연결·발행을 함께 저장하고 동일 내용 개정을 재사용한다', async () => {
    const first = await publication(await source())
    const scope = { kind: 'public' as const }
    const store = new DrizzleModelPerformancePublicationStore(f.database.db)
    const original = (await store.find(scope, first.id))!
    const payload = { schemaVersion: 2, sourceId: first.sourceId, models: [] }
    const contentHash = createHash('sha256')
      .update(JSON.stringify({ models: [], schemaVersion: 2, sourceId: first.sourceId }))
      .digest('hex')
    const id = randomUUID()
    const revisionId = randomUUID()
    const value = {
      ...original,
      id,
      revisionId,
      snapshotId: 'mperf-test-' + contentHash,
      payload,
      contentHash,
    }
    await new DrizzleUnitOfWork(f.database.db).run(async (tx) => {
      await tx.modelPerformance.insert(value)
      await tx.modelPerformance.moveHead(scope, first.sourceId, id, null, USER_ID, new Date())
    })
    expect(await store.findSnapshot(scope, first.sourceId, value.snapshotId)).toMatchObject({
      id,
      revisionId,
      payload,
      contentHash,
    })
    expect(await store.findRevision(scope, first.sourceId, contentHash)).toBe(revisionId)
    expect(
      (
        await f.database.client.query(
          'select evidence_id from reference_revision_evidence where revision_id=$1',
          [revisionId],
        )
      ).rows,
    ).toEqual([{ evidence_id: first.evidenceId }])
    await expect(
      store.insert({ ...value, id: randomUUID(), contentHash: '0'.repeat(64) }),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    await expect(
      new DrizzleUnitOfWork(f.database.db)
        .run((tx) =>
          tx.modelPerformance.insert({
            ...value,
            id: randomUUID(),
            snapshotId: value.snapshotId + '-review',
          }),
        )
        .catch((error: unknown) => (error as { cause?: { code?: string } }).cause?.code),
    ).resolves.toBe('23505')
    expect(
      (
        await f.database.client.query('select id from reference_revisions where id=$1', [
          revisionId,
        ])
      ).rows,
    ).toHaveLength(1)
  })

  it('0018을 기존 DB에 적용해도 가격 포인터·원문·기존 개정의 값과 해시가 바뀌지 않는다', async () => {
    const client = new PGlite()
    try {
      await client.waitReady
      for (const file of readdirSync('drizzle')
        .filter((file) => /^\d{4}_.*\.sql$/.test(file) && Number(file.slice(0, 4)) < 18)
        .sort())
        await client.exec(readFileSync('drizzle/' + file, 'utf8'))
      await seedPlatformIdentity({ client, db: drizzle({ client }), close: () => client.close() })
      await seedEvidence(client)
      const tables = [
        'catalog_sources',
        'reference_revisions',
        'source_evidence',
        'catalog_release_heads',
        'model_aliases',
      ]
      const before = await Promise.all(
        tables.map(async (table) => (await client.query('select * from ' + table)).rows),
      )
      await client.exec(readFileSync('drizzle/0018_model_performance_publication.sql', 'utf8'))
      const after = await Promise.all(
        tables.map(async (table) => (await client.query('select * from ' + table)).rows),
      )
      expect(after).toEqual(before)
      expect((await client.query('select * from model_performance_heads')).rows).toEqual([])
    } finally {
      await client.close()
    }
  })
})
