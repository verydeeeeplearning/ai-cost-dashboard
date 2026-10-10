import { createHash, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { SyncDecisionFactFeeds } from '@/application/enterprise/use-cases/sync-decision-fact-feeds'
import { DecisionFeedUnavailableError } from '@/application/enterprise/ports/decision-fact-feed'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { createSyntheticDecisionFeeds } from '@/infrastructure/enterprise/synthetic-decision-fact-feed'
import { parseDecisionFact } from '@/infrastructure/persistence/decision-fact-schema'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { EnterpriseUnitOfWork } from '@/application/enterprise/ports/enterprise-unit-of-work'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { ORG_ID, SECOND_ORG_ID, USER_ID, seedPlatformIdentity } from '../../../support/platform-db'

const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
const initial = '2026-10-10T00:00:00.000Z'
const context = {
  actor: {
    kind: 'user' as const,
    userId: USER_ID,
    verifiedEmail: null,
    memberships: [{ organizationId: ORG_ID, roles: ['admin' as const] }],
    platformRoles: [],
  },
  requestId: 'decision-feed-schedule',
  now: new Date(initial),
}

describe('합성 원천의 예약 갱신과 읽기 전용 자료 상태', () => {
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
  async function fixture(
    profile: 'integrated' | 'split' = 'integrated',
    batchSize = 500,
    unitOfWork: EnterpriseUnitOfWork = uow,
  ) {
    let at = initial
    const clock = { now: () => at }
    const company = await createSyntheticDecisionFeeds({
      scope,
      seed: randomUUID(),
      profile,
      clock,
      publicReader: { readFixed: async () => null },
      publicRequests: [],
    })
    const registrations = await Promise.all(
      company.feeds.map(async (feed) => ({
        feed,
        source: (await feed.describe(scope)).source,
        policy: {
          version: 'schedule-test/1',
          intervalMs: 60000,
          maxDataLagMs: 86400000,
          batchSize,
        },
      })),
    )
    const deps = {
      scope,
      unitOfWork,
      clock,
      registrations,
      codec: { parse: parseDecisionFact },
      ids: { next: randomUUID },
      hasher: {
        sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
      },
      delay: { wait: vi.fn(async () => {}) },
    }
    return {
      deps,
      scheduler: new SyncDecisionFactFeeds(deps),
      registrations,
      advance: (value: string) => {
        at = value
      },
    }
  }
  const counts = async (sourceId: string) =>
    (
      await db.client.query<{ facts: number; receipts: number }>(
        `select (select count(*)::int from enterprise_fact_records where source_id=$1) as facts,
    (select count(*)::int from enterprise_fact_batches where source_id=$1) as receipts`,
        [sourceId],
      )
    ).rows[0]!

  it('상태 조회는 원천 호출이나 업무 쓰기 없이 미수집 상태를 반환한다', async () => {
    const f = await fixture(),
      registration = f.registrations[0]!
    const describeFeed = vi.spyOn(registration.feed, 'describe')
    const read = vi.spyOn(registration.feed, 'readBatch')
    const result = await f.scheduler.read(context, scope)
    expect(result.sources[0]).toMatchObject({
      availability: 'empty',
      freshness: 'unknown',
      collection: 'not_started',
      dataThrough: null,
      lastSuccessfulCheckAt: null,
    })
    expect(describeFeed).not.toHaveBeenCalled()
    expect(read).not.toHaveBeenCalled()
    expect(await counts(registration.source.id)).toEqual({ facts: 0, receipts: 0 })
  })

  it('자동 갱신 뒤 다음 합성 시점과 재시작에서도 cursor를 이어간다', async () => {
    const f = await fixture()
    const first = await f.scheduler.sync(context, { scope, maxBatches: 8 })
    expect(first.sources[0]).toMatchObject({
      collection: 'caught_up',
      syntheticDependency: true,
      checkedThrough: initial,
    })
    const before = await counts(f.registrations[0]!.source.id)
    f.advance('2026-10-27T00:00:00.000Z')
    const result = await new SyncDecisionFactFeeds(f.deps).sync(context, { scope, maxBatches: 8 })
    expect(result.sources[0]!.checkedThrough).toBe('2026-10-27T00:00:00.000Z')
    expect((await counts(f.registrations[0]!.source.id)).facts).toBeGreaterThan(before.facts)
    const after = await counts(f.registrations[0]!.source.id)
    await f.scheduler.sync(context, { scope, maxBatches: 8 })
    expect(await counts(f.registrations[0]!.source.id)).toEqual(after)
  })

  it('빈 수집 성공은 확인 시각만 갱신하고 실제 자료 지연을 숨기지 않는다', async () => {
    const f = await fixture()
    const first = await f.scheduler.sync(context, { scope, maxBatches: 8 })
    const sourceId = f.registrations[0]!.source.id
    const before = await counts(sourceId)
    f.advance('2026-10-10T00:02:00.000Z')
    const after = await f.scheduler.sync(context, { scope, maxBatches: 8 })
    expect(after.sources[0]!.dataThrough).toBe(first.sources[0]!.dataThrough)
    expect(after.sources[0]!.lastSuccessfulCheckAt).toBe('2026-10-10T00:02:00.000Z')
    expect(after.sources[0]!.checkedThrough).toBe('2026-10-10T00:02:00.000Z')
    expect((await counts(sourceId)).facts).toBe(before.facts)
    expect((await counts(sourceId)).receipts).toBe(before.receipts + 1)
    f.advance('2026-10-20T00:00:00.000Z')
    const read = vi.spyOn(f.registrations[0]!.feed, 'readBatch')
    const state = await f.scheduler.read(context, scope)
    expect(state.sources[0]!.freshness).toBe('stale')
    expect(state.sources[0]!.dataThrough).toBe(first.sources[0]!.dataThrough)
    expect(read).not.toHaveBeenCalled()
  })

  it('제한한 batch만 처리하고 모든 원천에 순서대로 기회를 준다', async () => {
    const f = await fixture('split', 2)
    const result = await f.scheduler.sync(context, { scope, maxBatches: f.registrations.length })
    expect(result.batchesAttempted).toBe(f.registrations.length)
    expect(
      result.sources.every(
        (source) => source.collection === 'backlog' && source.availability === 'partial',
      ),
    ).toBe(true)
    for (const registration of f.registrations)
      expect((await counts(registration.source.id)).facts).toBe(2)
    const restarted = await new SyncDecisionFactFeeds(f.deps).sync(context, {
      scope,
      maxBatches: f.registrations.length,
    })
    expect(restarted.batchesAttempted).toBe(f.registrations.length)
    for (const registration of f.registrations)
      expect((await counts(registration.source.id)).facts).toBe(4)
  })

  it('한 원천 장애가 다른 원천 수집을 중단하지 않고 재시도 시각을 보존한다', async () => {
    const f = await fixture('split')
    const failed = f.registrations[0]!
    const fail = vi
      .spyOn(failed.feed, 'readBatch')
      .mockRejectedValue(new DecisionFeedUnavailableError(120000))
    const result = await f.scheduler.sync(context, { scope, maxBatches: 8 })
    expect(result.sources.find((source) => source.sourceId === failed.source.id)).toMatchObject({
      collection: 'retry_wait',
      availability: 'empty',
      retryAfter: '2026-10-10T00:02:00.000Z',
    })
    expect(
      result.sources
        .filter((source) => source.sourceId !== failed.source.id)
        .every((source) => source.collection === 'caught_up'),
    ).toBe(true)
    await new SyncDecisionFactFeeds(f.deps).sync(context, { scope, maxBatches: 8 })
    expect(fail).toHaveBeenCalledTimes(1)
    f.advance('2026-10-10T00:02:00.000Z')
    fail.mockRestore()
    const recovered = await f.scheduler.sync(context, { scope, maxBatches: 8 })
    expect(recovered.sources.find((source) => source.sourceId === failed.source.id)).toMatchObject({
      collection: 'caught_up',
      lastErrorCode: null,
    })
  })

  it('영구 오류는 자동 반복하지 않고 명시적 재시도에서도 기존 사실을 보존한다', async () => {
    const f = await fixture()
    const first = await f.scheduler.sync(context, { scope, maxBatches: 8 })
    const read = vi
      .spyOn(f.registrations[0]!.feed, 'readBatch')
      .mockRejectedValue(new Error('private endpoint secret'))
    f.advance('2026-10-11T00:00:00.000Z')
    const failure = await f.scheduler.sync(context, { scope, maxBatches: 8 })
    expect(failure.sources[0]).toMatchObject({
      collection: 'blocked',
      availability: 'partial',
      dataThrough: first.sources[0]!.dataThrough,
      lastErrorCode: 'FEED_PERMANENT_FAILURE',
    })
    expect(JSON.stringify(failure)).not.toContain('private endpoint')
    f.advance('2026-10-12T00:00:00.000Z')
    await f.scheduler.sync(context, { scope, maxBatches: 8 })
    expect(read).toHaveBeenCalledTimes(1)
    read.mockRestore()
    const recovered = await f.scheduler.sync(context, {
      scope,
      maxBatches: 8,
      retryFailedSourceIds: [f.registrations[0]!.source.id],
    })
    expect(recovered.sources[0]!.collection).toBe('caught_up')
  })

  it('현재 읽기 권한과 조직·mode를 확인한 뒤에만 상태를 조회한다', async () => {
    const f = await fixture()
    await f.scheduler.sync(context, { scope, maxBatches: 8 })
    await db.client.query(
      "update memberships set roles=array['budget_approver']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    try {
      const state = await f.scheduler.read(context, scope)
      expect(state.sources).toHaveLength(1)
      await expect(f.scheduler.sync(context, { scope, maxBatches: 8 })).rejects.toMatchObject({
        code: 'FORBIDDEN',
      })
      await expect(
        f.scheduler.read(context, { ...scope, organizationId: SECOND_ORG_ID }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
      await expect(
        f.scheduler.read(context, { ...scope, dataMode: 'customer' }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
      await db.client.query(
        "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
        [ORG_ID, USER_ID],
      )
      await expect(f.scheduler.read(context, scope)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    } finally {
      await db.client.query(
        "update memberships set roles=array['admin']::text[] where organization_id=$1 and user_id=$2",
        [ORG_ID, USER_ID],
      )
    }
  })

  it('조회 중 권한이 회수되면 마지막 검사에서 자료 상태도 반환하지 않는다', async () => {
    const f = await fixture()
    await f.scheduler.sync(context, { scope, maxBatches: 8 })
    let reads = 0
    const revoked: EnterpriseUnitOfWork = {
      run: (work) => uow.run(work),
      writeSnapshot: (work) => uow.writeSnapshot(work),
      readSnapshot: async (work) => {
        const value = await uow.readSnapshot(work)
        if (++reads === 1)
          await db.client.query(
            "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
            [ORG_ID, USER_ID],
          )
        return value
      },
    }
    try {
      await expect(
        new SyncDecisionFactFeeds({ ...f.deps, unitOfWork: revoked }).read(context, scope),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    } finally {
      await db.client.query(
        "update memberships set roles=array['admin']::text[] where organization_id=$1 and user_id=$2",
        [ORG_ID, USER_ID],
      )
    }
  })

  it('고객 어댑터·중복 원천·무한 실행 한도를 거부한다', async () => {
    const f = await fixture(),
      registration = f.registrations[0]!
    expect(
      () => new SyncDecisionFactFeeds({ ...f.deps, registrations: [registration, registration] }),
    ).toThrow()
    const customer = {
      ...registration.feed,
      adapterKind: 'customer' as const,
      describe: vi.fn(),
      readBatch: vi.fn(),
    }
    expect(
      () =>
        new SyncDecisionFactFeeds({
          ...f.deps,
          registrations: [{ ...registration, feed: customer }],
        }),
    ).toThrow()
    expect(customer.describe).not.toHaveBeenCalled()
    await expect(f.scheduler.sync(context, { scope, maxBatches: Infinity })).rejects.toThrow()
    await expect(
      f.scheduler.sync(context, { scope, maxBatches: 8, retryFailedSourceIds: ['unregistered'] }),
    ).rejects.toThrow()
  })

  it('같은 연결의 최근 실행 사건이 오래된 청구·사용량을 최신으로 가리지 않는다', async () => {
    const f = await fixture()
    const registrations = f.registrations.map((registration) => ({
      ...registration,
      policy: { ...registration.policy, maxDataLagMs: 3 * 86400000 },
    }))
    f.advance('2026-10-27T00:00:00.000Z')
    const result = await new SyncDecisionFactFeeds({ ...f.deps, registrations }).sync(context, {
      scope,
      maxBatches: 8,
    })
    expect(result.sources[0]!.coverage.find((item) => item.kind === 'execution')!.freshness).toBe(
      'current',
    )
    expect(result.sources[0]!.coverage.find((item) => item.kind === 'usage')!.freshness).toBe(
      'stale',
    )
    expect(result.sources[0]!.freshness).toBe('stale')
  })

  it('예약 수집 경계가 canonical hash와 다르면 SQL에서 저장 전체를 거부한다', async () => {
    const f = await fixture(),
      registration = f.registrations[0]!
    f.advance('2026-10-27T00:00:00.000Z')
    await f.scheduler.sync(context, { scope, maxBatches: 8 })
    const checkpoint = await uow.readSnapshot((tx) =>
      tx.facts!.getCheckpoint(scope, registration.source.id),
    )
    const before = await counts(registration.source.id)
    const batch = await registration.feed.readBatch({
      scope,
      sourceId: registration.source.id,
      cursor: checkpoint!.cursor,
      through: '2026-10-27T00:00:00.000Z',
      limit: 500,
    })
    expect(batch.records).toHaveLength(0)
    const canonicalPayload = canonicalJson({ batch, through: '2026-10-27T00:00:00.000Z' })
    await expect(
      uow.writeSnapshot((tx) =>
        tx.facts!.commitBatch({
          scope,
          sourceId: registration.source.id,
          receiptId: randomUUID(),
          batchHash: createHash('sha256').update(canonicalPayload).digest('hex'),
          canonicalPayload,
          expectedGeneration: checkpoint!.generation,
          batch,
          facts: [],
          receivedAt: '2026-10-27T00:00:00.000Z',
          requestedThrough: '2026-10-26T23:59:59.999Z',
          actorUserId: USER_ID,
          rejectionCode: null,
          retryAfter: null,
        }),
      ),
    ).rejects.toThrow('batch facts, canonical hash and checkpoint must commit together')
    expect(await counts(registration.source.id)).toEqual(before)
    expect(
      await uow.readSnapshot((tx) => tx.facts!.getCheckpoint(scope, registration.source.id)),
    ).toEqual(checkpoint)
  })

  it('같은 시각을 UTC와 국내 offset으로 표시해도 수집 요청 hash가 달라지지 않는다', async () => {
    const f = await fixture()
    f.advance('2026-10-10T09:00:00+09:00')
    const first = await f.scheduler.sync(context, { scope, maxBatches: 8 })
    const before = await counts(f.registrations[0]!.source.id)
    f.advance(initial)
    const next = await f.scheduler.sync(context, { scope, maxBatches: 8 })
    expect(next.sources[0]!.latestReceiptId).toBe(first.sources[0]!.latestReceiptId)
    expect(first.sources[0]!.checkedThrough).toBe(initial)
    expect(await counts(f.registrations[0]!.source.id)).toEqual(before)
  })
})
