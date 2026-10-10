import { createHash, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { IngestDecisionFacts } from '@/application/enterprise/use-cases/ingest-decision-facts'
import { DecisionFeedUnavailableError } from '@/application/enterprise/ports/decision-fact-feed'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { createSyntheticDecisionFeeds } from '@/infrastructure/enterprise/synthetic-decision-fact-feed'
import {
  decisionFactHash,
  parseDecisionFact,
} from '@/infrastructure/persistence/decision-fact-schema'
import type { EnterpriseUnitOfWork } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { DecisionFactBatch } from '@/application/enterprise/dtos/decision-fact-feed'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { ORG_ID, SECOND_ORG_ID, USER_ID, seedPlatformIdentity } from '../../../support/platform-db'

const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
const now = '2026-10-10T00:00:00.000Z'
const context = {
  actor: {
    kind: 'user' as const,
    userId: USER_ID,
    verifiedEmail: null,
    memberships: [{ organizationId: ORG_ID, roles: ['admin' as const] }],
    platformRoles: [],
  },
  requestId: 'fact-ingestion',
  now: new Date(now),
}

describe('원천 사실의 SQL 수집·재전송', () => {
  let db: TestDatabase
  let uow: DrizzleEnterpriseUnitOfWork
  beforeAll(async () => {
    db = await createTestDatabase()
    await seedPlatformIdentity(db)
    uow = new DrizzleEnterpriseUnitOfWork(db.db)
  })
  afterAll(async () => {
    await db?.close()
  })
  async function fixture(unitOfWork: EnterpriseUnitOfWork = uow) {
    const company = await createSyntheticDecisionFeeds({
      scope,
      seed: randomUUID(),
      profile: 'integrated',
      clock: { now: () => now },
      publicReader: { readFixed: async () => null },
      publicRequests: [],
    })
    const feed = company.feeds[0]!,
      { source } = await feed.describe(scope)
    const deps = {
      unitOfWork,
      feed,
      codec: { parse: parseDecisionFact },
      clock: { now: () => now },
      ids: { next: randomUUID },
      hasher: { sha256Hex: async (v: string) => createHash('sha256').update(v).digest('hex') },
      delay: { wait: vi.fn(async () => {}) },
    }
    const collector = new IngestDecisionFacts(deps)
    const batch = await feed.readBatch({
      scope,
      sourceId: source.id,
      cursor: null,
      through: now,
      limit: 20,
    })
    return { ...deps, collector, sourceId: source.id, batch }
  }
  const state = (sourceId: string) =>
    uow.readSnapshot((tx) => tx.facts!.getCheckpoint(scope, sourceId))
  const count = async (table: string, sourceId: string) =>
    Number(
      (
        await db.client.query<{ n: string }>(
          `select count(*) as n from ${table} where organization_id=$1 and data_mode=$2 and source_id=$3`,
          [ORG_ID, 'demo', sourceId],
        )
      ).rows[0]!.n,
    )

  it('합성 시계가 진행하면 지연 정정·부분 적용·롤백을 다음 cursor부터 저장한다', async () => {
    const f = await fixture()
    let at = now
    const clock = { now: () => at }
    const company = await createSyntheticDecisionFeeds({
      scope,
      seed: randomUUID(),
      profile: 'integrated',
      clock,
      publicReader: { readFixed: async () => null },
      publicRequests: [],
    })
    const feed = company.feeds[0]!,
      { source } = await feed.describe(scope)
    const collector = new IngestDecisionFacts({ ...f, clock, feed })
    const consume = async () => {
      for (let page = 0; page < 20; page++) {
        const result = await collector.syncOnce(context, {
          scope,
          sourceId: source.id,
          through: at,
          limit: 50,
        })
        expect(result.receipt.status).toBe('applied')
        if (result.receipt.acceptedCount === 0) return
      }
      throw new Error('합성 수집이 제한한 페이지 안에 끝나야 합니다.')
    }
    await consume()
    const before = await state(source.id)
    at = '2026-10-27T00:00:00.000Z'
    await consume()
    const available = await feed.readBatch({
      scope,
      sourceId: source.id,
      cursor: null,
      through: at,
      limit: 500,
    })
    expect(await count('enterprise_fact_records', source.id)).toBe(available.records.length)
    expect(Number((await state(source.id))!.acceptedTotal)).toBeGreaterThan(
      Number(before!.acceptedTotal),
    )
    expect(new Set(available.records.map((fact) => fact.kind)).size).toBe(9)
    for (const fact of available.records) {
      const saved = await uow.readSnapshot((tx) => tx.facts!.getFact(scope, source.id, fact))
      expect(saved?.fact).toEqual(fact)
      expect(saved?.fact.syntheticDependency).toBe(true)
      expect(saved?.parentPresent).toBe(fact.supersedes === null ? null : true)
    }
  })

  it('같은 batch를10회 받아도 사실·영수증·감사를 한 번만 저장한다', async () => {
    const f = await fixture()
    const first = await f.collector.ingestBatch(context, {
      scope,
      sourceId: f.sourceId,
      batch: f.batch,
    })
    for (let i = 0; i < 9; i++) {
      const replay = await f.collector.ingestBatch(context, {
        scope,
        sourceId: f.sourceId,
        batch: f.batch,
      })
      expect(replay.receipt.id).toBe(first.receipt.id)
      expect(replay.replayed).toBe(true)
    }
    expect(first.receipt.acceptedCount).toBe(20)
    expect(await count('enterprise_fact_records', f.sourceId)).toBe(20)
    expect(await count('enterprise_fact_batches', f.sourceId)).toBe(1)
    expect(
      (
        await db.client.query<{ n: number }>(
          'select count(*)::int as n from audit_events where target_id=$1',
          [first.receipt.id],
        )
      ).rows[0]!.n,
    ).toBe(1)
    expect((await state(f.sourceId))?.cursor).toBe(f.batch.nextCursor)
  })

  it('다시 시작한 수집기는 저장한 cursor 다음부터 수집한다', async () => {
    const f = await fixture()
    await f.collector.syncOnce(context, { scope, sourceId: f.sourceId, through: now, limit: 20 })
    const read = vi.spyOn(f.feed, 'readBatch')
    const restart = new IngestDecisionFacts(f)
    const next = await restart.syncOnce(context, {
      scope,
      sourceId: f.sourceId,
      through: now,
      limit: 20,
    })
    expect(read.mock.calls[0]![0].cursor).toBe(f.batch.nextCursor)
    expect(next.receipt.acceptedCount).toBe(20)
    expect(await count('enterprise_fact_records', f.sourceId)).toBe(40)
  })

  it('순서가 바뀐 같은 batch도 재전송으로 판단하고 범위 중복은1회만 수용한다', async () => {
    const f = await fixture()
    const first = await f.collector.ingestBatch(context, {
      scope,
      sourceId: f.sourceId,
      batch: f.batch,
    })
    const reverse = await f.collector.ingestBatch(context, {
      scope,
      sourceId: f.sourceId,
      batch: { ...f.batch, records: [...f.batch.records].reverse() },
    })
    expect(reverse.receipt.id).toBe(first.receipt.id)
    const next = await f.feed.readBatch({
      scope,
      sourceId: f.sourceId,
      cursor: f.batch.nextCursor,
      through: now,
      limit: 20,
    })
    const result = await f.collector.ingestBatch(context, {
      scope,
      sourceId: f.sourceId,
      batch: { ...next, records: [f.batch.records[0]!, ...next.records] },
    })
    expect(result.receipt.acceptedCount).toBe(20)
    expect(result.receipt.duplicateCount).toBe(1)
  })

  it('같은 원천 key/revision의 다른 내용은 격리하고 cursor를 유지한다', async () => {
    const f = await fixture()
    await f.collector.ingestBatch(context, { scope, sourceId: f.sourceId, batch: f.batch })
    const changed = { ...f.batch.records[0]!, serviceKey: 'different-service' }
    const fact = { ...changed, payloadHash: decisionFactHash(changed) }
    const result = await f.collector.ingestBatch(context, {
      scope,
      sourceId: f.sourceId,
      batch: { ...f.batch, cursor: f.batch.nextCursor, nextCursor: 'conflict', records: [fact] },
    })
    expect(result.receipt.status).toBe('rejected')
    expect(result.receipt.rejectionCode).toBe('FACT_REVISION_CONFLICT')
    expect((await state(f.sourceId))?.cursor).toBe(f.batch.nextCursor)
    expect(await count('enterprise_fact_records', f.sourceId)).toBe(20)
    expect(
      (
        await db.client.query<{ raw: unknown }>(
          'select quarantined_payload as raw from enterprise_fact_batches where id=$1',
          [result.receipt.id],
        )
      ).rows[0]?.raw,
    ).not.toBeNull()
    const next = await f.feed.readBatch({
      scope,
      sourceId: f.sourceId,
      cursor: f.batch.nextCursor,
      through: now,
      limit: 20,
    })
    await f.collector.ingestBatch(context, { scope, sourceId: f.sourceId, batch: next })
    const replay = await f.collector.ingestBatch(context, {
      scope,
      sourceId: f.sourceId,
      batch: { ...f.batch, cursor: f.batch.nextCursor, nextCursor: 'conflict', records: [fact] },
    })
    expect(replay).toEqual({ receipt: result.receipt, replayed: true })
  })

  it('형식·hash 오류는 원문을 격리하며 정상 부분도 확정하지 않는다', async () => {
    const f = await fixture()
    const bad: DecisionFactBatch = {
      ...f.batch,
      records: [
        { ...f.batch.records[0]!, payloadHash: 'f'.repeat(64) },
        ...f.batch.records.slice(1),
      ],
    }
    const result = await f.collector.ingestBatch(context, {
      scope,
      sourceId: f.sourceId,
      batch: bad,
    })
    expect(result.receipt.status).toBe('rejected')
    expect(result.receipt.rejectedCount).toBe(20)
    expect(await count('enterprise_fact_records', f.sourceId)).toBe(0)
    expect((await state(f.sourceId))?.cursor).toBeNull()
    const corrected = await f.collector.ingestBatch(context, {
      scope,
      sourceId: f.sourceId,
      batch: f.batch,
    })
    expect(corrected.receipt.status).toBe('applied')
  })

  it('감사 실패는 사실·영수증·cursor를 함께 rollback한다', async () => {
    const broken: EnterpriseUnitOfWork = {
      readSnapshot: (work) => uow.readSnapshot(work),
      run: (work) => uow.run(work),
      writeSnapshot: (work) =>
        uow.writeSnapshot((tx) =>
          work({
            ...tx,
            audit: {
              append: async () => {
                throw new Error('audit unavailable')
              },
            },
          }),
        ),
    }
    const f = await fixture(broken)
    await expect(
      f.collector.ingestBatch(context, { scope, sourceId: f.sourceId, batch: f.batch }),
    ).rejects.toThrow('audit unavailable')
    expect(await count('enterprise_fact_records', f.sourceId)).toBe(0)
    expect(await count('enterprise_fact_batches', f.sourceId)).toBe(0)
    expect(await state(f.sourceId)).toBeNull()
    expect(
      (
        await new IngestDecisionFacts({ ...f, unitOfWork: uow }).ingestBatch(context, {
          scope,
          sourceId: f.sourceId,
          batch: f.batch,
        })
      ).receipt.acceptedCount,
    ).toBe(20)
  })

  it('외부 수집은 transaction 밖에서 수행하고 권한 회수 후 저장하지 않는다', async () => {
    let depth = 0
    const observe: EnterpriseUnitOfWork = {
      readSnapshot: async (work) => {
        depth++
        try {
          return await uow.readSnapshot(work)
        } finally {
          depth--
        }
      },
      writeSnapshot: async (work) => {
        depth++
        try {
          return await uow.writeSnapshot(work)
        } finally {
          depth--
        }
      },
      run: (work) => uow.run(work),
    }
    const f = await fixture(observe),
      original = f.feed.readBatch.bind(f.feed)
    vi.spyOn(f.feed, 'readBatch').mockImplementation(async (input) => {
      expect(depth).toBe(0)
      const result = await original(input)
      await db.client.query(
        "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
        [ORG_ID, USER_ID],
      )
      return result
    })
    try {
      await expect(
        f.collector.syncOnce(context, { scope, sourceId: f.sourceId, through: now, limit: 20 }),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' })
      expect(await count('enterprise_fact_records', f.sourceId)).toBe(0)
    } finally {
      await db.client.query(
        "update memberships set roles=array['admin']::text[] where organization_id=$1 and user_id=$2",
        [ORG_ID, USER_ID],
      )
    }
  })

  it('다른 조직·mode의 자료는 격리 보관에도 섞지 않는다', async () => {
    const f = await fixture()
    for (const changed of [{ organizationId: SECOND_ORG_ID }, { dataMode: 'customer' as const }]) {
      await expect(
        f.collector.ingestBatch(context, {
          scope,
          sourceId: f.sourceId,
          batch: { ...f.batch, records: [{ ...f.batch.records[0]!, ...changed }] },
        }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    }
    expect(await count('enterprise_fact_batches', f.sourceId)).toBe(0)
  })

  it('일시 오류만 제한 횟수 재시도하고 영구 오류를 반복하지 않는다', async () => {
    const f = await fixture(),
      read = vi.spyOn(f.feed, 'readBatch')
    read.mockRejectedValueOnce(new DecisionFeedUnavailableError()).mockResolvedValueOnce(f.batch)
    expect(
      (
        await f.collector.syncOnce(context, {
          scope,
          sourceId: f.sourceId,
          through: now,
          limit: 20,
        })
      ).receipt.status,
    ).toBe('applied')
    expect(read).toHaveBeenCalledTimes(2)
    expect(f.delay.wait).toHaveBeenCalledTimes(1)
    const g = await fixture(),
      fail = vi.spyOn(g.feed, 'readBatch').mockRejectedValue(new DecisionFeedUnavailableError())
    const result = await g.collector.syncOnce(context, {
      scope,
      sourceId: g.sourceId,
      through: now,
      limit: 20,
    })
    expect(fail).toHaveBeenCalledTimes(3)
    expect(result.receipt.rejectionCode).toBe('FEED_TEMPORARILY_UNAVAILABLE')
    expect((await state(g.sourceId))?.cursor).toBeNull()
  })

  it('사실과 처리 결과는 직접 SQL로 수정하거나 삭제할 수 없다', async () => {
    const f = await fixture()
    const result = await f.collector.ingestBatch(context, {
      scope,
      sourceId: f.sourceId,
      batch: f.batch,
    })
    for (const statement of [
      'update enterprise_fact_records set service_key=service_key where batch_id=$1',
      'delete from enterprise_fact_records where batch_id=$1',
      'update enterprise_fact_batches set duplicate_count=duplicate_count where id=$1',
      'delete from enterprise_fact_batches where id=$1',
    ])
      await expect(db.client.query(statement, [result.receipt.id])).rejects.toThrow()
    expect(await count('enterprise_fact_records', f.sourceId)).toBe(20)
  })

  it('수집 위치만 변경하거나 payload와 다른 SQL 메타데이터를 넣을 수 없다', async () => {
    const f = await fixture()
    const result = await f.collector.ingestBatch(context, {
      scope,
      sourceId: f.sourceId,
      batch: f.batch,
    })
    await expect(
      db.client.query(
        "update enterprise_fact_checkpoints set cursor='skipped' where source_id=$1",
        [f.sourceId],
      ),
    ).rejects.toThrow()
    await expect(
      db.client.query(
        `insert into enterprise_fact_records
      (id,organization_id,data_mode,source_id,source_record_key,source_revision,identity_hash,parent_identity_hash,kind,service_key,period_start,period_end,event_time,observed_at,payload_hash,payload,batch_id,ingested_at)
      select $1,organization_id,data_mode,source_id,source_record_key||'-forged',source_revision,$2,parent_identity_hash,kind,service_key,period_start,period_end,event_time,observed_at,payload_hash,payload,batch_id,ingested_at
      from enterprise_fact_records where batch_id=$3 limit 1`,
        [randomUUID(), 'b'.repeat(64), result.receipt.id],
      ),
    ).rejects.toThrow()
    expect((await state(f.sourceId))?.cursor).toBe(f.batch.nextCursor)
  })

  it('정정이 원본보다 먼저 도착해도 둘 다 보존하고 부모의 도착을 구분한다', async () => {
    const f = await fixture(),
      parent = f.batch.records[0]!
    const changed = {
      ...parent,
      sourceRevision: 'late-correction',
      operation: 'correct' as const,
      supersedes: {
        sourceRecordKey: parent.sourceRecordKey,
        sourceRevision: parent.sourceRevision,
      },
    }
    const child = { ...changed, payloadHash: decisionFactHash(changed) }
    const first = { ...f.batch, records: [child], hasMore: false, nextCursor: 'child' }
    await f.collector.ingestBatch(context, { scope, sourceId: f.sourceId, batch: first })
    const read = () => uow.readSnapshot((tx) => tx.facts!.getFact(scope, f.sourceId, child))
    expect((await read())?.parentPresent).toBe(false)
    await f.collector.ingestBatch(context, {
      scope,
      sourceId: f.sourceId,
      batch: { ...first, cursor: 'child', nextCursor: 'parent', records: [parent] },
    })
    expect((await read())?.parentPresent).toBe(true)
    expect((await read())?.fact.payloadHash).toBe(child.payloadHash)
  })

  it('PostgreSQL이 허용하지 않는 원천 문자열은 JSON text로 격리한다', async () => {
    const f = await fixture()
    for (const sourceRecordKey of ['bad\0key', 'bad\ud800key']) {
      const bad = { ...f.batch, records: [{ ...f.batch.records[0]!, sourceRecordKey }] }
      const result = await f.collector.ingestBatch(context, {
        scope,
        sourceId: f.sourceId,
        batch: bad,
      })
      expect(result.receipt.rejectionCode).toBe('INVALID_FACT_BATCH')
      const raw = (
        await db.client.query<{ raw: string }>(
          'select quarantined_payload as raw from enterprise_fact_batches where id=$1',
          [result.receipt.id],
        )
      ).rows[0]!.raw
      expect(JSON.parse(raw).records[0].sourceRecordKey).toBe(sourceRecordKey)
    }
    expect(await count('enterprise_fact_records', f.sourceId)).toBe(0)
  })

  it('영구 오류는 재시도하지 않고 긴 retry-after는 예약 시각만 반환한다', async () => {
    const f = await fixture(),
      read = vi.spyOn(f.feed, 'readBatch').mockRejectedValue(new Error('sensitive source error'))
    const result = await f.collector.syncOnce(context, {
      scope,
      sourceId: f.sourceId,
      through: now,
      limit: 20,
    })
    expect(read).toHaveBeenCalledTimes(1)
    expect(result.receipt.rejectionCode).toBe('FEED_PERMANENT_FAILURE')
    expect(JSON.stringify(result)).not.toContain('sensitive')
    const g = await fixture(),
      delayed = vi
        .spyOn(g.feed, 'readBatch')
        .mockRejectedValue(new DecisionFeedUnavailableError(60000))
    const retry = await g.collector.syncOnce(context, {
      scope,
      sourceId: g.sourceId,
      through: now,
      limit: 20,
    })
    expect(delayed).toHaveBeenCalledTimes(1)
    expect(g.delay.wait).not.toHaveBeenCalled()
    expect(retry.receipt.retryAfter).toBe('2026-10-10T00:01:00.000Z')
  })

  it('실제 고객 어댑터는 describe나 수집 호출 전에 차단한다', async () => {
    const f = await fixture()
    const feed = { adapterKind: 'customer' as const, describe: vi.fn(), readBatch: vi.fn() }
    await expect(
      new IngestDecisionFacts({ ...f, feed }).syncOnce(context, {
        scope,
        sourceId: f.sourceId,
        through: now,
        limit: 20,
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    expect(feed.describe).not.toHaveBeenCalled()
    expect(feed.readBatch).not.toHaveBeenCalled()
    expect(await uow.readSnapshot(async (tx) => 'commitBatch' in tx.facts!)).toBe(false)
  })

  it.each(['watermark', 'dataThrough'] as const)(
    '요청한 through 이후의 %s를 수집 위치로 확정하지 않는다',
    async (field) => {
      const f = await fixture()
      vi.spyOn(f.feed, 'readBatch').mockResolvedValue({ ...f.batch, [field]: now })
      await expect(
        f.collector.syncOnce(context, {
          scope,
          sourceId: f.sourceId,
          through: '2026-10-09T00:00:00.000Z',
          limit: 20,
        }),
      ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
      expect(await state(f.sourceId)).toBeNull()
    },
  )

  it('원천이 batch 형식 자체를 깨뜨리면 저장 전에 명시적으로 거부한다', async () => {
    const f = await fixture()
    vi.spyOn(f.feed, 'readBatch').mockResolvedValue(null as unknown as DecisionFactBatch)
    await expect(
      f.collector.syncOnce(context, { scope, sourceId: f.sourceId, through: now, limit: 20 }),
    ).rejects.toMatchObject({ code: 'MALFORMED_REQUEST' })
    expect(await state(f.sourceId)).toBeNull()
  })

  it.each(['checkpoint_missing', 'hash_forged'])(
    'batch와 수집 위치의 commit 무결성을 검사한다: %s',
    async (failure) => {
      const f = await fixture(),
        id = randomUUID()
      const empty = {
        ...f.batch,
        records: [],
        hasMore: false,
        nextCursor: 'empty',
        watermark: null,
        dataThrough: null,
      }
      const hash = createHash('sha256').update(canonicalJson(empty)).digest('hex')
      await expect(
        db.client.transaction(async (tx) => {
          await tx.query(
            'insert into enterprise_fact_checkpoints (organization_id,data_mode,source_id,updated_at) values ($1,$2,$3,$4)',
            [ORG_ID, 'demo', f.sourceId, now],
          )
          await tx.query(
            `insert into enterprise_fact_batches
        (id,organization_id,data_mode,source_id,batch_hash,status,generation,accepted_count,duplicate_count,rejected_count,input_cursor,next_cursor,received_at,actor_user_id,manifest)
        values ($1,$2,'demo',$3,$4,'applied',1,0,0,0,null,'empty',$5,$6,$7::jsonb)`,
            [
              id,
              ORG_ID,
              f.sourceId,
              failure === 'hash_forged' ? 'f'.repeat(64) : hash,
              now,
              USER_ID,
              JSON.stringify(empty),
            ],
          )
          if (failure !== 'checkpoint_missing')
            await tx.query(
              "update enterprise_fact_checkpoints set generation=1,last_batch_id=$1,cursor='empty' where source_id=$2",
              [id, f.sourceId],
            )
        }),
      ).rejects.toThrow('batch facts, canonical hash and checkpoint must commit together')
      expect(await state(f.sourceId)).toBeNull()
      expect(await count('enterprise_fact_batches', f.sourceId)).toBe(0)
    },
  )

  it('빈 batch와 중복만 포함한 batch도 정확한 개수와 재전송 결과를 보존한다', async () => {
    const f = await fixture()
    await f.collector.ingestBatch(context, { scope, sourceId: f.sourceId, batch: f.batch })
    const duplicate = {
      ...f.batch,
      cursor: f.batch.nextCursor,
      nextCursor: 'duplicates',
      hasMore: false,
    }
    const result = await f.collector.ingestBatch(context, {
      scope,
      sourceId: f.sourceId,
      batch: duplicate,
    })
    expect(result.receipt).toMatchObject({ acceptedCount: 0, duplicateCount: 20, generation: 2 })
    const empty = { ...duplicate, cursor: 'duplicates', records: [] }
    const receipt = await f.collector.ingestBatch(context, {
      scope,
      sourceId: f.sourceId,
      batch: empty,
    })
    expect(receipt.receipt).toMatchObject({
      status: 'applied',
      acceptedCount: 0,
      duplicateCount: 0,
      generation: 3,
    })
    expect(
      (await f.collector.ingestBatch(context, { scope, sourceId: f.sourceId, batch: empty }))
        .replayed,
    ).toBe(true)
    expect(await state(f.sourceId)).toMatchObject({
      acceptedTotal: '20',
      duplicateTotal: '20',
      rejectedTotal: '0',
      generation: 3,
    })
  })

  it('경합으로 오래된 cursor를 받은 다른 batch와 watermark 후퇴를 구분한다', async () => {
    const f = await fixture()
    await f.collector.ingestBatch(context, { scope, sourceId: f.sourceId, batch: f.batch })
    await expect(
      f.collector.ingestBatch(context, {
        scope,
        sourceId: f.sourceId,
        batch: { ...f.batch, nextCursor: 'stale-request' },
      }),
    ).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
    const regressed = await f.collector.ingestBatch(context, {
      scope,
      sourceId: f.sourceId,
      batch: {
        ...f.batch,
        cursor: f.batch.nextCursor,
        nextCursor: 'regressed',
        records: [],
        hasMore: false,
        watermark: null,
      },
    })
    expect(regressed.receipt.rejectionCode).toBe('FACT_CURSOR_INVALID')
    expect((await state(f.sourceId))?.generation).toBe(1)
  })

  it('저장된 처리 결과도 현재 권한이 회수되면 재전송으로 반환하지 않는다', async () => {
    const f = await fixture()
    await f.collector.ingestBatch(context, { scope, sourceId: f.sourceId, batch: f.batch })
    await db.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    try {
      await expect(
        f.collector.ingestBatch(context, { scope, sourceId: f.sourceId, batch: f.batch }),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' })
      expect(await count('enterprise_fact_batches', f.sourceId)).toBe(1)
    } finally {
      await db.client.query(
        "update memberships set roles=array['admin']::text[] where organization_id=$1 and user_id=$2",
        [ORG_ID, USER_ID],
      )
    }
  })
})
