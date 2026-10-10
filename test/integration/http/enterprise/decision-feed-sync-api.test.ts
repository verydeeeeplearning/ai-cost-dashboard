import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createDecisionFeedSyncRoutes } from '@/infrastructure/http/routes/enterprise-decision-feed-sync-api'
import { SyntheticDecisionFeedSyncRunner } from '@/infrastructure/enterprise/synthetic-decision-feed-sync-runner'
import { DecisionFeedSyncRuns } from '@/application/enterprise/use-cases/decision-feed-sync-runs'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import type { EnterpriseUnitOfWork } from '@/application/enterprise/ports/enterprise-unit-of-work'
import { createProjectHttpFixture } from '../../../support/project-http'
import { callRoute } from '../../../support/http'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../../support/platform-db'

const base = `/api/organizations/${ORG_ID}/enterprise/fact-feeds`
const params = { organizationId: ORG_ID }
const through = '2026-10-10T00:00:00.000Z'
describe('합성 자동 갱신 실행 HTTP와 저장된 재개', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  let uow: DrizzleEnterpriseUnitOfWork
  let at = new Date(through)
  beforeAll(async () => {
    f = await createProjectHttpFixture()
    uow = new DrizzleEnterpriseUnitOfWork(f.database.db)
  })
  afterAll(async () => {
    await f?.database.close()
  })
  function fixture() {
    let depth = 0
    const unitOfWork: EnterpriseUnitOfWork = {
      run: (work) => uow.run(work),
      readSnapshot: (work) => uow.readSnapshot(work),
      writeSnapshot: async (work) => {
        depth++
        try {
          return await uow.writeSnapshot(work)
        } finally {
          depth--
        }
      },
    }
    const runner = new SyntheticDecisionFeedSyncRunner({
      unitOfWork,
      ids: f.deps.ids,
      hasher: f.deps.hasher,
    })
    const deps = {
      ...f.deps,
      unitOfWork,
      idempotency: { ...f.deps.idempotency, unitOfWork },
      clock: { now: () => at.toISOString() },
      requestNow: () => at,
      runner,
      writerEnabled: true,
    }
    return { runner, deps, routes: createDecisionFeedSyncRoutes(deps), depth: () => depth }
  }
  const create = (
    routes: ReturnType<typeof createDecisionFeedSyncRoutes>,
    key = randomUUID(),
    value = through,
  ) =>
    callRoute(
      routes.syncCreate,
      f.request(base + '/sync-runs', 'POST', { dataMode: 'demo', through: value }, key),
      params,
    )

  it('명령을 먼저 저장하고 transaction 밖에서 수집하며 같은 key는 같은 실행을 반환한다', async () => {
    const h = fixture(),
      key = randomUUID()
    const execute = h.runner.run.bind(h.runner)
    const run = vi.spyOn(h.runner, 'run').mockImplementation((...args) => {
      expect(h.depth()).toBe(0)
      return execute(...args)
    })
    const first = await create(h.routes, key)
    expect(first.status).toBe(201)
    const job = first.body as { id: string; state: string; outcome: string; through: string }
    expect(job).toMatchObject({ state: 'completed', outcome: 'checked', through })
    expect(run).toHaveBeenCalledTimes(1)
    const replay = await create(h.routes, key)
    expect(replay.status).toBe(200)
    expect(replay.body).toEqual(first.body)
    expect(run).toHaveBeenCalledTimes(1)
    const changed = await create(h.routes, key, '2026-10-11T00:00:00.000Z')
    expect(changed.status).toBe(409)
    expect(changed.body).toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' })
    expect(
      (
        await f.database.client.query<{ n: number }>(
          'select count(*)::int as n from enterprise_feed_sync_runs where command_id=$1',
          [key],
        )
      ).rows[0]!.n,
    ).toBe(1)
  })

  it('재생성한 서버 구성으로 다음 합성 시점부터 이어받고 GET은 수집하지 않는다', async () => {
    const h = fixture()
    const first = await create(h.routes, randomUUID(), '2026-10-27T00:00:00.000Z')
    expect(first.status).toBe(201)
    const restarted = fixture(),
      run = vi.spyOn(restarted.runner, 'run')
    const state = await callRoute(
      restarted.routes.feedsRead,
      f.request(base + '?dataMode=demo'),
      params,
    )
    expect(state.status).toBe(200)
    expect(state.headers.get('cache-control')).toContain('no-store')
    expect(
      (state.body as { sources: { checkedThrough: string; coverage: unknown[] }[] }).sources[0]!
        .checkedThrough,
    ).toBe('2026-10-27T00:00:00.000Z')
    expect(run).not.toHaveBeenCalled()
    expect((await create(restarted.routes, randomUUID(), through)).status).toBe(409)
  })

  it('현재 권한을 재검사해 완료 명령의 replay와 조회도 제한한다', async () => {
    const h = fixture(),
      key = randomUUID()
    const first = await create(h.routes, key, '2026-10-28T00:00:00.000Z')
    expect(first.status).toBe(201)
    const job = first.body as { id: string }
    await f.database.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    try {
      expect((await create(h.routes, key, '2026-10-28T00:00:00.000Z')).status).toBe(403)
      expect(
        (
          await callRoute(
            h.routes.syncRead,
            f.request(base + '/sync-runs/' + job.id + '?dataMode=demo'),
            { ...params, runId: job.id },
          )
        ).status,
      ).toBe(403)
      expect(
        (await callRoute(h.routes.feedsRead, f.request(base + '?dataMode=demo'), params)).status,
      ).toBe(403)
    } finally {
      await f.database.client.query(
        "update memberships set roles=array['admin']::text[] where organization_id=$1 and user_id=$2",
        [ORG_ID, USER_ID],
      )
    }
  })

  it('실행 도중 중단돼도 저장한 실행을 다시 읽고 재개한다', async () => {
    const h = fixture(),
      key = randomUUID()
    const fail = vi
      .spyOn(h.runner, 'run')
      .mockRejectedValueOnce(new Error('private-secret-endpoint'))
    const first = await create(h.routes, key, '2026-10-29T00:00:00.000Z')
    expect(first.status).toBe(201)
    expect(first.body).toMatchObject({ state: 'failed', errorCode: 'FEED_SYNC_FAILED' })
    expect(JSON.stringify(first.body)).not.toContain('private-secret')
    fail.mockRestore()
    const job = first.body as { id: string }
    const restarted = fixture()
    const resumed = await callRoute(
      restarted.routes.syncResume,
      f.request(base + '/sync-runs/' + job.id + '/resume', 'POST', { dataMode: 'demo' }),
      { ...params, runId: job.id },
    )
    expect(resumed.status).toBe(200)
    expect(resumed.body).toMatchObject({ id: job.id, state: 'completed', attempt: 2 })
  })

  it('같은 실행의 유효 lease는 중복 처리하지 않고 만료 뒤 새 세대만 완료한다', async () => {
    const h = fixture(),
      key = randomUUID()
    let release!: () => void
    const started = new Promise<void>((resolve) => {
      const original = h.runner.run.bind(h.runner)
      vi.spyOn(h.runner, 'run').mockImplementationOnce(async (...args) => {
        resolve()
        await new Promise<void>((done) => {
          release = done
        })
        return original(...args)
      })
    })
    const request = create(h.routes, key, '2026-10-30T00:00:00.000Z')
    const ready = await Promise.race([started.then(() => true), request])
    expect(ready).toBe(true)
    const duplicate = await create(h.routes, key, '2026-10-30T00:00:00.000Z')
    expect(duplicate.status).toBe(202)
    const job = duplicate.body as { id: string; leaseGeneration: number }
    expect(duplicate.body).toMatchObject({ state: 'running', attempt: 1 })
    at = new Date(at.getTime() + 121000)
    const resumed = await callRoute(
      h.routes.syncResume,
      f.request(base + '/sync-runs/' + job.id + '/resume', 'POST', { dataMode: 'demo' }),
      { ...params, runId: job.id },
    )
    expect(resumed.status).toBe(200)
    expect(resumed.body).toMatchObject({
      state: 'completed',
      attempt: 2,
      leaseGeneration: job.leaseGeneration + 1,
    })
    release()
    expect((await request).status).toBe(409)
  })

  it('다른 조직·customer·원천 URL·중복 query·잘못된 origin과 미활성 쓰기를 거부한다', async () => {
    const h = fixture()
    expect(
      (
        await callRoute(
          h.routes.feedsRead,
          f.request(base + '?dataMode=demo&dataMode=demo'),
          params,
        )
      ).status,
    ).toBe(400)
    expect(
      (await callRoute(h.routes.feedsRead, f.request(base + '?dataMode=customer'), params)).status,
    ).toBe(400)
    expect(
      (
        await callRoute(
          h.routes.syncCreate,
          f.request(base + '/sync-runs', 'POST', {
            dataMode: 'demo',
            through,
            sourceUrl: 'https://customer.invalid',
          }),
          params,
        )
      ).status,
    ).toBe(400)
    const request = f.request(base + '/sync-runs', 'POST', { dataMode: 'demo', through })
    request.headers.set('origin', 'https://other.invalid')
    expect((await callRoute(h.routes.syncCreate, request, params)).status).toBe(403)
    const disabled = createDecisionFeedSyncRoutes({ ...h.deps, writerEnabled: false })
    expect((await create(disabled)).status).toBe(422)
    const id = randomUUID()
    expect(
      (
        await callRoute(
          h.routes.syncRead,
          f.request(
            `/api/organizations/${SECOND_ORG_ID}/enterprise/fact-feeds/sync-runs/${id}?dataMode=demo`,
          ),
          { organizationId: SECOND_ORG_ID, runId: id },
        )
      ).status,
    ).toBe(404)
  })

  it('요청·실행 시각의 밀리초를 보존하고 실행 소유 토큰은 응답에서 제외한다', async () => {
    at = new Date('2026-10-10T00:03:00.567Z')
    const h = fixture(),
      target = '2026-10-31T00:00:00.123Z'
    const result = await create(h.routes, randomUUID(), target)
    expect(result.status).toBe(201)
    expect(result.body).toMatchObject({
      through: target,
      createdAt: at.toISOString(),
      updatedAt: at.toISOString(),
      state: 'completed',
    })
    expect(result.body).not.toHaveProperty('leaseOwner')
    expect(result.body).not.toHaveProperty('requestHash')
  })

  it('실제 시간이 진행해도 GET은 새 수집 없이 자료의 오래됨만 갱신한다', async () => {
    at = new Date('2026-12-10T00:00:00.000Z')
    const h = fixture(),
      run = vi.spyOn(h.runner, 'run')
    const result = await callRoute(h.routes.feedsRead, f.request(base + '?dataMode=demo'), params)
    expect(result.status).toBe(200)
    expect(result.body).toMatchObject({
      generatedAt: at.toISOString(),
      sources: [
        expect.objectContaining({ freshness: 'stale', checkedThrough: '2026-10-31T00:00:00.123Z' }),
      ],
    })
    expect(run).not.toHaveBeenCalled()
  })

  it('감사 실패는 새 실행 요청을 함께 되돌리고 같은 key로 다시 요청할 수 있다', async () => {
    const h = fixture(),
      key = randomUUID()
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
    const result = await create(
      createDecisionFeedSyncRoutes({ ...h.deps, unitOfWork: broken }),
      key,
      '2026-12-10T00:00:00.000Z',
    )
    expect(result.status).toBe(500)
    expect(
      (
        await f.database.client.query<{ n: number }>(
          'select count(*)::int as n from enterprise_feed_sync_runs where command_id=$1',
          [key],
        )
      ).rows[0]!.n,
    ).toBe(0)
    expect((await create(h.routes, key, '2026-12-10T00:00:00.000Z')).status).toBe(201)
  })

  it('완료 기록의 수정·삭제와 canonical 요청 hash 위조를 SQL에서 거부한다', async () => {
    const row = (
      await f.database.client.query<{ id: string }>(
        'select id from enterprise_feed_sync_runs where organization_id=$1 order by sequence desc limit 1',
        [ORG_ID],
      )
    ).rows[0]!
    await expect(
      f.database.client.query('update enterprise_feed_sync_runs set outcome=outcome where id=$1', [
        row.id,
      ]),
    ).rejects.toThrow('immutable')
    await expect(
      f.database.client.query('delete from enterprise_feed_sync_runs where id=$1', [row.id]),
    ).rejects.toThrow()
    await expect(f.database.client.query('truncate enterprise_feed_sync_runs')).rejects.toThrow()
    await expect(
      f.database.client.query(
        `insert into enterprise_feed_sync_runs (id,organization_id,data_mode,command_id,requested_by,request_hash,"through",retry_failed,generator_version,policy_version,created_at,updated_at,state,attempt,lease_generation,receipt_ids)
      select $1,organization_id,data_mode,$2,requested_by,$3,"through"+interval '1 day',retry_failed,generator_version,policy_version,created_at,created_at,'queued',0,0,'[]'::jsonb from enterprise_feed_sync_runs where id=$4`,
        [randomUUID(), randomUUID(), 'f'.repeat(64), row.id],
      ),
    ).rejects.toThrow('sync request hash mismatch')
  })

  it('세 번 중단된 실행은 만료 후 실패로 종료해 다음 갱신을 막지 않는다', async () => {
    const h = fixture(),
      scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
    const created = await new DecisionFeedSyncRuns(h.deps).create(
      { actor: await f.deps.currentActor.current(), requestId: 'exhausted', now: at },
      { scope, commandId: randomUUID(), through: '2026-12-11T00:00:00.000Z', retryFailed: false },
    )
    for (let attempt = 0; attempt < 3; attempt++) {
      await uow.writeSnapshot((tx) =>
        tx.feedSyncRuns!.claim(
          scope,
          created.run.id,
          randomUUID(),
          at.toISOString(),
          new Date(at.getTime() + 120000).toISOString(),
        ),
      )
      at = new Date(at.getTime() + 121000)
    }
    const resumed = await callRoute(
      h.routes.syncResume,
      f.request(base + '/sync-runs/' + created.run.id + '/resume', 'POST', { dataMode: 'demo' }),
      { ...params, runId: created.run.id },
    )
    expect(resumed.status).toBe(200)
    expect(resumed.body).toMatchObject({
      state: 'failed',
      attempt: 3,
      errorCode: 'FEED_SYNC_FAILED',
    })
    expect((await create(h.routes, randomUUID(), '2026-12-12T00:00:00.000Z')).status).toBe(201)
  })

  it('상태 조회 중 합성 시점이 전진하면 새 실행 경계로 한 번 재조회한다', async () => {
    const h = fixture(),
      read = h.runner.read.bind(h.runner)
    vi.spyOn(h.runner, 'read').mockImplementationOnce(async (...args) => {
      expect((await create(h.routes, randomUUID(), '2026-12-13T00:00:00.000Z')).status).toBe(201)
      return read(...args)
    })
    const response = await callRoute(h.routes.feedsRead, f.request(base + '?dataMode=demo'), params)
    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({
      latestRun: { through: '2026-12-13T00:00:00.000Z', state: 'completed' },
      sources: [expect.objectContaining({ checkedThrough: '2026-12-13T00:00:00.000Z' })],
    })
  })
})
