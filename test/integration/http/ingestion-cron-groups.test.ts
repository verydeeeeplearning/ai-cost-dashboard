import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AggregatorFeed } from '@/application/platform/ports/aggregator-feeds'
import { RunAggregatorCrossCheck } from '@/application/platform/use-cases/ingestion/scheduled-checks'
import { DbPublishedPriceReader } from '@/infrastructure/db/repositories/published-price-reader'
import { DbScheduledCheckStore } from '@/infrastructure/db/repositories/scheduled-check-store'
import {
  createIngestionRoutes,
  type IngestionCronSettings,
} from '@/infrastructure/http/routes/ingestion-api'
import { FakeConnector, ManualClock, page, PAGES } from '../../support/ingestion-fakes'
import { callRoute } from '../../support/http'
import { createProjectHttpFixture, HTTP_NOW } from '../../support/project-http'

const SECRET = 'cron-secret-value-0123456789abcdef'
const PRODUCTION: IngestionCronSettings = { secret: SECRET, production: true, enabled: true }
const GROUPS: Readonly<Record<string, string>> = {
  'fake-gpu': 'gpu-rental',
  'fake-gpu-broken': 'gpu-rental',
  'fake-prices': 'inference-api',
  'fake-aggregator': 'aggregators',
}

const LONG_PAGES = {
  first: page(null, 'p2'),
  p2: page('p2', 'p3'),
  p3: page('p3', 'p4'),
  p4: page('p4', 'p5'),
  p5: page('p5', null),
}

describe('출처 그룹별 예약 수집 I6(2D 7-4, Test 7.11)', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  let clock: ManualClock
  let connectors: Record<string, FakeConnector>
  let sources: Record<string, string>
  let feedCalls: number

  beforeEach(async () => {
    f = await createProjectHttpFixture()
    clock = new ManualClock(HTTP_NOW.getTime())
    feedCalls = 0
    connectors = {
      'fake-gpu': new FakeConnector(PAGES),
      'fake-gpu-broken': new FakeConnector({ first: new Error('원문 구조가 다르다') }),
      'fake-prices': new FakeConnector(PAGES),
      // 집계기 그룹의 수집이 시간 예산(240초)을 대부분 사용하는 경우를 만든다. 페이지 5개를 45초씩 수집한다.
      'fake-aggregator': new FakeConnector(LONG_PAGES, () => clock.advance(45_000)),
    }
    sources = {}
    for (const type of Object.keys(connectors)) {
      sources[type] = randomUUID()
      await f.database.client.query(
        `insert into catalog_sources (id,kind,scope_key,connector_type,parser_version,enabled,freshness_hours)
         values ($1,'price','public',$2,'fake/1',true,24)`,
        [sources[type], type],
      )
    }
  })
  afterEach(async () => f.database.close())

  const feed: AggregatorFeed = {
    aggregator: 'litellm',
    fetchObservations: async () => {
      feedCalls += 1
      return [
        {
          aggregator: 'litellm',
          provider: 'groq',
          model: 'llama-3.3-70b',
          dimension: 'input_token',
          rate: '0.59',
        },
      ]
    },
  }
  const routes = () =>
    createIngestionRoutes({
      ...f.deps,
      connectors: { connectorFor: (source) => connectors[source.connectorType] ?? null },
      clock,
      cron: PRODUCTION,
      groups: {
        names: ['inference-api', 'gpu-rental', 'aggregators', 'benchmarks'],
        groupOf: (connectorType) => GROUPS[connectorType] ?? null,
        checks: (group) =>
          group === 'aggregators'
            ? [
                new RunAggregatorCrossCheck({
                  prices: new DbPublishedPriceReader(f.database.db),
                  feeds: [feed],
                  checks: new DbScheduledCheckStore(f.database.db),
                  clock,
                }),
              ]
            : [],
      },
    })
  const cron = (group: string | null, authorization: string | null = `Bearer ${SECRET}`) =>
    callRoute(
      routes().I6,
      new Request(
        `https://example.test/api/internal/ingestion/daily${group === null ? '' : `?group=${group}`}`,
        { headers: authorization === null ? {} : { Authorization: authorization } },
      ),
    )
  const head = async () =>
    (
      await f.database.client.query<{ current_release_id: string; generation: number }>(
        "select current_release_id, generation from catalog_release_heads where scope_key='public'",
      )
    ).rows

  it('그룹을 지정하면 해당 그룹의 출처만 수집하고, 같은 날짜의 두 번째 호출은 새 실행을 만들지 않는다', async () => {
    // Act
    const first = await cron('inference-api')
    const second = await cron('inference-api')

    // Assert
    expect(first).toMatchObject({
      status: 200,
      body: {
        date: '2026-09-28',
        group: 'inference-api',
        runs: [{ sourceId: sources['fake-prices'], outcome: 'executed', status: 'completed' }],
        checks: [],
      },
    })
    expect(second.body).toMatchObject({ runs: [{ outcome: 'already_completed' }] })
    expect(connectors['fake-gpu']!.calls).toEqual([])
    expect(connectors['fake-aggregator']!.calls).toEqual([])
  })

  it('인증을 먼저 확인하고, 등록하지 않은 그룹은 실행을 만들지 않고 422로 거부한다', async () => {
    // Act
    const unauthenticated = await cron('gpu-rental', null)
    const unknown = await cron('unknown-group')

    // Assert
    expect(unauthenticated.status).toBe(401)
    expect(unknown).toMatchObject({ status: 422, body: { code: 'VALIDATION_FAILED' } })
    const runs = await f.database.client.query('select id from ingestion_runs')
    expect(runs.rows).toHaveLength(0)
  })

  it('한 출처가 실패해도 같은 그룹의 다른 출처를 수집하고, 현재 가격 포인터를 바꾸지 않는다', async () => {
    // Arrange
    const before = await head()

    // Act
    const result = await cron('gpu-rental')

    // Assert
    const runs = (result.body as { runs: { sourceId: string; status: string }[] }).runs
    expect(runs.find(({ sourceId }) => sourceId === sources['fake-gpu'])?.status).toBe('completed')
    expect(runs.find(({ sourceId }) => sourceId === sources['fake-gpu-broken'])?.status).not.toBe(
      'completed',
    )
    expect(await head()).toEqual(before)
  })

  it('집계기 그룹은 수집 뒤 교차 검증 보고서를 날짜별로 1건 저장하고, 발행 후보와 포인터를 바꾸지 않는다', async () => {
    // Arrange
    connectors['fake-aggregator'] = new FakeConnector(PAGES)
    const before = await head()

    // Act
    const first = await cron('aggregators')
    const staged = await f.database.client.query('select count(*)::int as n from staged_records')
    const second = await cron('aggregators')

    // Assert
    expect(first.body).toMatchObject({
      group: 'aggregators',
      checks: [{ checkType: 'aggregator_cross_check', outcome: 'executed' }],
    })
    expect(second.body).toMatchObject({
      checks: [{ checkType: 'aggregator_cross_check', outcome: 'already_completed' }],
    })
    expect(feedCalls).toBe(1)
    const stored = await f.database.client.query<{ check_type: string; checked_on: string }>(
      "select check_type, to_char(checked_on,'YYYY-MM-DD') as checked_on from scheduled_checks",
    )
    expect(stored.rows).toEqual([
      { check_type: 'aggregator_cross_check', checked_on: '2026-09-28' },
    ])
    const stagedAfter = await f.database.client.query(
      'select count(*)::int as n from staged_records',
    )
    expect(stagedAfter.rows).toEqual(staged.rows)
    expect(await head()).toEqual(before)
  })

  it('수집이 시간 예산을 대부분 사용하면 교차 검증을 시작하지 않고, 다음 호출이 이어서 실행한다', async () => {
    // Act
    const first = await cron('aggregators')
    const second = await cron('aggregators')

    // Assert
    expect(first.body).toMatchObject({
      checks: [{ checkType: 'aggregator_cross_check', outcome: 'not_started' }],
    })
    expect(second.body).toMatchObject({
      runs: [{ outcome: 'already_completed' }],
      checks: [{ checkType: 'aggregator_cross_check', outcome: 'executed' }],
    })
  })

  it('그룹을 지정하지 않은 기존 호출은 모든 출처를 수집하고, 확인 작업을 실행하지 않는다', async () => {
    // Act
    const result = await cron(null)

    // Assert
    expect((result.body as { runs: unknown[] }).runs).toHaveLength(4)
    expect(result.body).not.toHaveProperty('checks')
    expect(feedCalls).toBe(0)
  })
})
