import { randomUUID, createHash } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ReadDecisionFactLineage } from '@/application/enterprise/use-cases/read-decision-fact-lineage'
import { IngestDecisionFacts } from '@/application/enterprise/use-cases/ingest-decision-facts'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { parseDecisionFact } from '@/infrastructure/persistence/decision-fact-schema'
import type { DecisionFact } from '@/domain/enterprise/decision-fact'
import { DECISION_FACT_KINDS } from '@/domain/enterprise/decision-fact'
import type { DecisionFactBatch } from '@/application/enterprise/dtos/decision-fact-feed'
import type { EnterpriseUnitOfWork } from '@/application/enterprise/ports/enterprise-unit-of-work'
import { MAX_DECISION_FACT_LINEAGE_NODES } from '@/domain/enterprise/decision-fact-lineage'
import {
  factScope as scope,
  makeDecisionFact,
  correctDecisionFact,
} from '../../../support/decision-facts'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { USER_ID, ORG_ID, SECOND_ORG_ID, seedPlatformIdentity } from '../../../support/platform-db'

const now = '2026-10-10T00:00:00.000Z'
const context = {
  actor: {
    kind: 'user' as const,
    userId: USER_ID,
    verifiedEmail: null,
    memberships: [{ organizationId: ORG_ID, roles: ['admin' as const] }],
    platformRoles: [],
  },
  requestId: 'fact-lineage',
  now: new Date(now),
}

describe('원천 정정 사슬의 실제 저장·조회', () => {
  let db: TestDatabase, uow: DrizzleEnterpriseUnitOfWork, reader: ReadDecisionFactLineage
  beforeAll(async () => {
    db = await createTestDatabase()
    await seedPlatformIdentity(db)
    uow = new DrizzleEnterpriseUnitOfWork(db.db)
    reader = new ReadDecisionFactLineage(uow)
  })
  afterAll(async () => {
    await db?.close()
  })
  function fixture() {
    const sourceId = `synthetic-${randomUUID()}`,
      original = makeDecisionFact({ sourceId })
    const source = { id: sourceId, connectionId: sourceId, factKinds: [...DECISION_FACT_KINDS] }
    const collector = new IngestDecisionFacts({
      unitOfWork: uow,
      feed: {
        adapterKind: 'synthetic',
        describe: async () => ({
          source,
          connection: {
            id: sourceId,
            adapterKind: 'synthetic',
            availability: 'available',
            effort: null,
          },
        }),
        readBatch: async () => {
          throw new Error('push fixture')
        },
      },
      codec: { parse: parseDecisionFact },
      clock: { now: () => now },
      ids: { next: randomUUID },
      hasher: { sha256Hex: async (v: string) => createHash('sha256').update(v).digest('hex') },
      delay: { wait: async () => {} },
    })
    let cursor: string | null = null
    const ingest = async (records: readonly DecisionFact[]) => {
      const batch: DecisionFactBatch = {
        format: 'ai-cost-dashboard/decision-fact-batch',
        version: 1,
        scope,
        sourceId,
        records,
        cursor,
        nextCursor: randomUUID(),
        watermark: now,
        dataThrough: now,
        hasMore: false,
      }
      const result = await collector.ingestBatch(context, { scope, sourceId, batch })
      expect(result.receipt.status).toBe('applied')
      cursor = batch.nextCursor
    }
    const read = (key = original) => reader.execute(context, { scope, sourceId, key })
    return { sourceId, original, ingest, read }
  }

  it('부모 미도착·정정·취소를 순서대로 조회해도 원문과 감사 수는 바뀌지 않는다', async () => {
    const f = fixture(),
      child = correctDecisionFact(f.original, '2', { sourceRecordKey: 'corrected-key' })
    await f.ingest([child])
    expect((await f.read(child)).lineage.state).toBe('pending')
    await f.ingest([f.original])
    expect(await f.read()).toMatchObject({
      lineage: { state: 'current', current: child },
      changeFromAnchor: 'replaced',
    })
    const cancelled = correctDecisionFact(child, '3', { operation: 'cancel' })
    await f.ingest([cancelled])
    const before = (await db.client.query('select count(*)::int as n from audit_events')).rows
    for (let i = 0; i < 3; i++) expect((await f.read()).changeFromAnchor).toBe('withdrawn')
    expect((await db.client.query('select count(*)::int as n from audit_events')).rows).toEqual(
      before,
    )
    expect(
      (await uow.readSnapshot((tx) => tx.facts!.getFact(scope, f.sourceId, f.original)))?.fact,
    ).toEqual(f.original)
  })
  it('같은 키의 연결 없는 개정과 분기를 DB에서도 빠뜨리지 않는다', async () => {
    const f = fixture()
    await f.ingest([f.original, makeDecisionFact({ ...f.original, sourceRevision: '2' })])
    expect((await f.read()).lineage).toMatchObject({ state: 'conflicted', current: null })
    const g = fixture()
    await g.ingest([
      g.original,
      correctDecisionFact(g.original, '2', { sourceRecordKey: 'branch-a' }),
      correctDecisionFact(g.original, '3', { sourceRecordKey: 'branch-b' }),
    ])
    expect((await g.read()).lineage).toMatchObject({ state: 'conflicted', current: null })
  })
  it('SQL 탐색이 순환해도 종료하며 무관한 원천과 조직을 반환하지 않는다', async () => {
    const f = fixture()
    const a = makeDecisionFact({
      ...f.original,
      operation: 'correct',
      supersedes: { sourceRecordKey: 'cycle-b', sourceRevision: '2' },
    })
    const b = correctDecisionFact(a, '2', { sourceRecordKey: 'cycle-b' })
    await f.ingest([a, b, makeDecisionFact({ ...f.original, sourceRecordKey: 'unrelated' })])
    const result = await f.read()
    expect(result.lineage.state).toBe('conflicted')
    expect(result.lineage.revisions).toHaveLength(2)
    await expect(
      reader.execute(context, {
        scope: { ...scope, organizationId: SECOND_ORG_ID },
        sourceId: f.sourceId,
        key: a,
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      reader.execute(context, {
        scope: { ...scope, dataMode: 'customer' },
        sourceId: f.sourceId,
        key: a,
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
  it('이전 요청에 권한이 있어도 재조회에서는 현재 원천 자료 권한을 적용한다', async () => {
    const f = fixture()
    await f.ingest([f.original])
    await f.read()
    await db.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    try {
      await expect(f.read()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    } finally {
      await db.client.query(
        "update memberships set roles=array['admin']::text[] where organization_id=$1 and user_id=$2",
        [ORG_ID, USER_ID],
      )
    }
  })
  it('조회 한도를 넘은 결과를 일부만 반환하지 않고 다국어 원천 키를 보존한다', async () => {
    const f = fixture(),
      sourceRecordKey = '한'.repeat(510) + '😀'
    await f.ingest(
      Array.from({ length: MAX_DECISION_FACT_LINEAGE_NODES + 1 }, (_, i) =>
        makeDecisionFact({ ...f.original, sourceRecordKey, sourceRevision: String(i + 1) }),
      ),
    )
    await expect(f.read({ ...f.original, sourceRecordKey })).rejects.toMatchObject({
      code: 'PAYLOAD_TOO_LARGE',
    })
    const saved = await uow.readSnapshot((tx) =>
      tx.facts!.getFact(scope, f.sourceId, { sourceRecordKey, sourceRevision: '1' }),
    )
    expect(saved?.fact.sourceRecordKey).toBe(sourceRecordKey)
    await db.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    try {
      await expect(f.read({ ...f.original, sourceRecordKey })).rejects.toMatchObject({
        code: 'FORBIDDEN',
      })
    } finally {
      await db.client.query(
        "update memberships set roles=array['admin']::text[] where organization_id=$1 and user_id=$2",
        [ORG_ID, USER_ID],
      )
    }
  })
  it('조회 권한만 있는 담당자는 볼 수 있고 읽은 직후 권한 회수는 반환 전에 검사한다', async () => {
    const f = fixture()
    await f.ingest([f.original])
    await db.client.query(
      "update memberships set roles=array['budget_approver']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    let reads = 0
    const wrapper: EnterpriseUnitOfWork = {
      readSnapshot: async (work) => {
        const result = await uow.readSnapshot(work)
        if (++reads === 1)
          await db.client.query(
            "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
            [ORG_ID, USER_ID],
          )
        return result
      },
      writeSnapshot: (work) => uow.writeSnapshot(work),
      run: (work) => uow.run(work),
    }
    try {
      expect((await f.read()).lineage.state).toBe('current')
      await expect(
        new ReadDecisionFactLineage(wrapper).execute(context, {
          scope,
          sourceId: f.sourceId,
          key: f.original,
        }),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    } finally {
      await db.client.query(
        "update memberships set roles=array['admin']::text[] where organization_id=$1 and user_id=$2",
        [ORG_ID, USER_ID],
      )
    }
  })
})
