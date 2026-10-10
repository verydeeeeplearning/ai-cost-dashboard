import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createDecisionFeedSyncRoutes } from '@/infrastructure/http/routes/enterprise-decision-feed-sync-api'
import { SyntheticDecisionFeedSyncRunner } from '@/infrastructure/enterprise/synthetic-decision-feed-sync-runner'
import { DecisionFeedSyncRuns } from '@/application/enterprise/use-cases/decision-feed-sync-runs'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { createProjectHttpFixture } from '../../../support/project-http'
import { callRoute } from '../../../support/http'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../../support/platform-db'
import {
  parseDecisionFeedPollOptions,
  pollDecisionFeeds,
} from '../../../../scripts/decision-feed-poll'

const base = `/api/organizations/${ORG_ID}/enterprise/fact-feeds/sync-runs/tick`
const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
describe('자동 주기 호출은 저장한 실행과 원천 상태를 이어받는다', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  let uow: DrizzleEnterpriseUnitOfWork
  let at = new Date('2026-10-10T00:00:00.000Z')
  beforeAll(async () => {
    f = await createProjectHttpFixture()
    uow = new DrizzleEnterpriseUnitOfWork(f.database.db)
  })
  afterAll(async () => {
    await f?.database.close()
  })
  function fixture() {
    const runner = new SyntheticDecisionFeedSyncRunner({
      unitOfWork: uow,
      ids: f.deps.ids,
      hasher: f.deps.hasher,
    })
    const deps = {
      ...f.deps,
      unitOfWork: uow,
      idempotency: { ...f.deps.idempotency, unitOfWork: uow },
      clock: { now: () => at.toISOString() },
      requestNow: () => at,
      runner,
      writerEnabled: true,
    }
    return {
      runner,
      deps,
      routes: createDecisionFeedSyncRoutes(deps),
      runs: new DecisionFeedSyncRuns(deps),
    }
  }
  const tick = (h: ReturnType<typeof fixture>, body: unknown = { dataMode: 'demo' }) =>
    callRoute(h.routes.syncTick, f.request(base, 'POST', body), { organizationId: ORG_ID })
  const count = async () =>
    (
      await f.database.client.query<{ n: number }>(
        'select count(*)::int as n from enterprise_feed_sync_runs',
      )
    ).rows[0]!.n

  it('입력 시점 없이 서버 시각으로 공급하고 같은 주기의 재전송은 새 실행을 만들지 않는다', async () => {
    const h = fixture(),
      run = vi.spyOn(h.runner, 'run')
    const first = await tick(h)
    expect(first.status).toBe(200)
    expect(first.body).toMatchObject({
      status: 'processed',
      syntheticDependency: true,
      run: { state: 'completed', through: at.toISOString(), outcome: 'checked' },
    })
    const n = await count()
    const again = await tick(fixture())
    expect(again.body).toMatchObject({
      status: 'waiting',
      nextAttemptAt: '2026-10-10T00:01:00.000Z',
    })
    expect(await count()).toBe(n)
    expect(run).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(first.body)).not.toMatch(/leaseOwner|requestHash/)
    expect(first.headers.get('cache-control')).toContain('no-store')
  })

  it('다음 주기는 새 원천 개정을 저장하고 빈 확인으로 자료 기준일을 전진시키지 않는다', async () => {
    at = new Date('2026-10-10T00:01:00.000Z')
    const h = fixture()
    const before = await h.runs.feeds(
      { actor: await f.deps.currentActor.current(), requestId: 'tick-before', now: at },
      scope,
    )
    const next = await tick(h)
    expect(next.body).toMatchObject({ status: 'processed', run: { through: at.toISOString() } })
    const after = await h.runs.feeds(
      { actor: await f.deps.currentActor.current(), requestId: 'tick-after', now: at },
      scope,
    )
    expect(after.sources[0]!.lastCheckedAt).toBe(at.toISOString())
    expect(after.sources[0]!.dataThrough).toBe(before.sources[0]!.dataThrough)
    at = new Date('2026-10-27T00:00:00.000Z')
    expect((await tick(fixture())).body).toMatchObject({ status: 'processed' })
    const advanced = await h.runs.feeds(
      { actor: await f.deps.currentActor.current(), requestId: 'tick-advanced', now: at },
      scope,
    )
    expect(BigInt(advanced.sources[0]!.acceptedTotal)).toBeGreaterThan(
      BigInt(after.sources[0]!.acceptedTotal),
    )
  })

  it('저장 직후 중단된 queued 실행을 다시 시작하며 유효 lease는 중복 수집하지 않는다', async () => {
    at = new Date('2026-10-28T00:00:00.000Z')
    const h = fixture(),
      context = { actor: await f.deps.currentActor.current(), requestId: 'interrupted', now: at }
    const saved = await h.runs.create(context, {
      scope,
      commandId: f.deps.ids.next(),
      through: at.toISOString(),
      retryFailed: false,
    })
    let release!: () => void
    let started!: () => void
    const ready = new Promise<void>((resolve) => {
      started = resolve
    })
    const original = h.runner.run.bind(h.runner)
    const run = vi.spyOn(h.runner, 'run').mockImplementationOnce(async (...args) => {
      started()
      await new Promise<void>((resolve) => {
        release = resolve
      })
      return original(...args)
    })
    const first = tick(h)
    expect(await Promise.race([ready.then(() => true), first])).toBe(true)
    const duplicate = await tick(fixture())
    expect(duplicate.status).toBe(202)
    expect(duplicate.body).toMatchObject({
      status: 'waiting',
      run: { id: saved.run.id, state: 'running', attempt: 1 },
    })
    release()
    expect((await first).body).toMatchObject({
      status: 'processed',
      run: { id: saved.run.id, state: 'completed' },
    })
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('실행기 오류는 주기를 기다린 뒤 같은 실행을 최대 세 번 재개하고 무한 새 실행을 만들지 않는다', async () => {
    at = new Date('2026-10-29T00:00:00.000Z')
    const h = fixture(),
      failed = vi.spyOn(h.runner, 'run').mockRejectedValue(new Error('private-token'))
    const first = await tick(h),
      n = await count()
    expect(first.body).toMatchObject({ status: 'waiting', run: { state: 'failed', attempt: 1 } })
    expect((await tick(h)).body).toMatchObject({ status: 'waiting', run: { attempt: 1 } })
    for (let attempt = 2; attempt <= 3; attempt++) {
      at = new Date(at.getTime() + 60000)
      expect((await tick(h)).body).toMatchObject({
        status: attempt === 3 ? 'exhausted' : 'waiting',
        run: { state: 'failed', attempt },
      })
    }
    at = new Date(at.getTime() + 60000)
    const exhausted = await tick(fixture())
    expect(exhausted.body).toMatchObject({ status: 'exhausted', nextAttemptAt: null })
    expect(JSON.stringify(exhausted.body)).not.toContain('private-token')
    expect(await count()).toBe(n)
    expect(failed).toHaveBeenCalledTimes(3)
  })

  it('현재 권한·조직·mode·strict body·origin·writer 비활성을 기존 경계로 거부한다', async () => {
    const h = fixture()
    expect((await tick(h, { dataMode: 'demo', through: at.toISOString() })).status).toBe(400)
    expect((await tick(h, { dataMode: 'customer' })).status).toBe(422)
    const request = f.request(base, 'POST', { dataMode: 'demo' })
    request.headers.set('origin', 'https://other.invalid')
    expect((await callRoute(h.routes.syncTick, request, { organizationId: ORG_ID })).status).toBe(
      403,
    )
    const other = await callRoute(
      h.routes.syncTick,
      f.request(base, 'POST', { dataMode: 'demo' }),
      {
        organizationId: SECOND_ORG_ID,
      },
    )
    expect(other.status).toBe(200)
    expect(other.body).toMatchObject({ run: { organizationId: SECOND_ORG_ID, state: 'completed' } })
    expect(
      (
        await callRoute(h.routes.syncTick, f.request(base, 'POST', { dataMode: 'demo' }), {
          organizationId: '99999999-9999-4999-8999-999999999999',
        })
      ).status,
    ).toBe(404)
    const disabled = createDecisionFeedSyncRoutes({ ...h.deps, writerEnabled: false })
    expect(
      (
        await callRoute(disabled.syncTick, f.request(base, 'POST', { dataMode: 'demo' }), {
          organizationId: ORG_ID,
        })
      ).status,
    ).toBe(422)
    await f.database.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    try {
      expect((await tick(h)).status).toBe(403)
    } finally {
      await f.database.client.query(
        "update memberships set roles=array['admin']::text[] where organization_id=$1 and user_id=$2",
        [ORG_ID, USER_ID],
      )
    }
  })

  it('만료한 lease를 새 구성에서 이어받고 주기 호출기로 여러 차례 HTTP와 checkpoint를 갱신한다', async () => {
    at = new Date('2026-11-01T00:00:00.000Z')
    const h = fixture(),
      context = { actor: await f.deps.currentActor.current(), requestId: 'expired', now: at }
    const saved = await h.runs.create(context, {
      scope,
      commandId: f.deps.ids.next(),
      through: at.toISOString(),
      retryFailed: false,
    })
    await uow.writeSnapshot((tx) =>
      tx.feedSyncRuns!.claim(
        scope,
        saved.run.id,
        f.deps.ids.next(),
        at.toISOString(),
        new Date(at.getTime() + 120000).toISOString(),
      ),
    )
    at = new Date(at.getTime() + 121000)
    expect((await tick(fixture())).body).toMatchObject({
      status: 'processed',
      run: { id: saved.run.id, attempt: 2 },
    })
    const n = await count(),
      reports: unknown[] = []
    const result = await pollDecisionFeeds(
      parseDecisionFeedPollOptions(
        ['--organization-id', ORG_ID, '--ticks', '3', '--origin', 'http://127.0.0.1:3199'],
        'fixture-token',
      ),
      {
        fetch: (url, init) =>
          fixture().routes.syncTick(new Request(String(url), init), {
            params: Promise.resolve({ organizationId: ORG_ID }),
          }),
        wait: async () => {
          at = new Date(at.getTime() + 60000)
        },
        report: (value) => reports.push(value),
      },
    )
    expect(result).toEqual({ ticks: 3, reason: 'tick_limit' })
    expect(reports).toEqual([
      { tick: 1, status: 'processed' },
      { tick: 2, status: 'processed' },
      { tick: 3, status: 'processed' },
    ])
    expect(await count()).toBe(n + 3)
    const state = await h.runs.feeds(context, scope)
    expect(state.sources[0]!.checkedThrough).toBe(at.toISOString())
  })

  it('영구 원천 오류와 합성 구간 종료는 새 실행 없이 상태만 반환한다', async () => {
    const h = fixture(),
      n = await count()
    const original = h.runner.read.bind(h.runner)
    const read = vi.spyOn(h.runner, 'read').mockImplementation(async (...args) => {
      const result = await original(...args)
      return {
        ...result,
        sources: result.sources.map((source) => ({
          ...source,
          collection: 'blocked' as const,
          nextAttemptAt: null,
        })),
      }
    })
    expect((await tick(h)).body).toMatchObject({ status: 'blocked', nextAttemptAt: null })
    expect(await count()).toBe(n)
    read.mockRestore()
    at = new Date('2027-05-01T00:00:00.000Z')
    expect((await tick(h)).body).toMatchObject({
      status: 'processed',
      run: { through: h.runner.configuration.maximumThrough },
    })
    const atEnd = await count()
    expect((await tick(fixture())).body).toMatchObject({
      status: 'outside_window',
      nextAttemptAt: null,
    })
    expect(await count()).toBe(atEnd)
    await expect(
      h.runs.create(
        { actor: await f.deps.currentActor.current(), requestId: 'stale-tick', now: at },
        {
          scope,
          commandId: f.deps.ids.next(),
          through: h.runner.configuration.maximumThrough,
          retryFailed: false,
          expectedPreviousRunId: null,
        },
      ),
    ).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
    expect(await count()).toBe(atEnd)
  })
})
