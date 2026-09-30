import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Actor } from '@/domain/platform/access/authorize'
import {
  createIngestionRoutes,
  type IngestionCronSettings,
} from '@/infrastructure/http/routes/ingestion-api'
import { FakeConnector, ManualClock, PAGES } from '../../support/ingestion-fakes'
import { callRoute } from '../../support/http'
import { ORG_ID, USER_ID } from '../../support/platform-db'
import { createProjectHttpFixture, HTTP_NOW } from '../../support/project-http'

const SECRET = 'cron-secret-value-0123456789abcdef'
const PUBLISHER: Actor = {
  kind: 'user',
  userId: USER_ID,
  verifiedEmail: 'owner@example.com',
  memberships: [{ organizationId: ORG_ID, roles: ['admin'] }],
  platformRoles: ['price_publisher'],
}
const PRODUCTION: IngestionCronSettings = { secret: SECRET, production: true, enabled: true }

describe('수집 실행·재개·일일 Cron API I2·I5·I6(2C 4-6)', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  let sourceId: string
  let connector: FakeConnector

  beforeEach(async () => {
    f = await createProjectHttpFixture()
    sourceId = randomUUID()
    connector = new FakeConnector(PAGES)
    await f.database.client.query(
      `insert into catalog_sources (id,kind,scope_key,connector_type,parser_version,enabled,freshness_hours)
       values ($1,'price','public','fake-prices','fake/1',true,24)`,
      [sourceId],
    )
  })
  afterEach(async () => f.database.close())

  const routes = (cron: IngestionCronSettings = PRODUCTION) =>
    createIngestionRoutes({
      ...f.deps,
      connectors: {
        connectorFor: (source) => (source.connectorType === 'fake-prices' ? connector : null),
      },
      clock: new ManualClock(HTTP_NOW.getTime()),
      cron,
    })
  const cron = (authorization: string | null, settings?: IngestionCronSettings) =>
    callRoute(
      routes(settings).I6,
      new Request('https://example.test/api/internal/ingestion/daily', {
        headers: authorization === null ? {} : { Authorization: authorization },
      }),
    )
  const statusOf = async (runId: string) =>
    (
      await f.database.client.query<{ status: string; trigger: string }>(
        'select status,trigger from ingestion_runs where id=$1',
        [runId],
      )
    ).rows[0]

  it('Cron은 CRON_SECRET이 없으면 503, Bearer가 없거나 다르면 401이고, 실행을 만들지 않는다', async () => {
    // Act
    const missing = await cron(`Bearer ${SECRET}`, { ...PRODUCTION, secret: null })
    const none = await cron(null)
    const wrong = await cron('Bearer wrong-secret')
    const session = await cron('Bearer session-token')

    // Assert
    expect(missing).toMatchObject({ status: 503, body: { code: 'PLATFORM_NOT_CONFIGURED' } })
    expect([none.status, wrong.status, session.status]).toEqual([401, 401, 401])
    const runs = await f.database.client.query('select id from ingestion_runs')
    expect(runs.rows).toHaveLength(0)
    expect(connector.calls).toEqual([])
  })

  it('production이 아니거나 예약 수집을 끈 배포(복원 확인 등)는 올바른 키에도 503이다', async () => {
    // Act
    const preview = await cron(`Bearer ${SECRET}`, { ...PRODUCTION, production: false })
    const disabled = await cron(`Bearer ${SECRET}`, { ...PRODUCTION, enabled: false })

    // Assert
    expect(preview).toMatchObject({ status: 503, body: { code: 'PLATFORM_NOT_CONFIGURED' } })
    expect(disabled.status).toBe(503)
    expect(connector.calls).toEqual([])
  })

  it('올바른 키는 등록 출처의 일일 실행을 수집하고, 같은 UTC 날짜의 두 번째 호출은 새 실행을 만들지 않는다', async () => {
    // Act
    const first = await cron(`Bearer ${SECRET}`)
    const second = await cron(`Bearer ${SECRET}`)

    // Assert
    expect(first).toMatchObject({
      status: 200,
      body: {
        date: '2026-09-28',
        runs: [{ sourceId, status: 'completed', outcome: 'executed', pageCount: 3 }],
      },
    })
    expect(first.headers.get('cache-control')).toContain('no-store')
    expect(second.body).toMatchObject({ runs: [{ outcome: 'already_completed' }] })
    const runs = await f.database.client.query<{ trigger: string; dedup_key: string }>(
      'select trigger,dedup_key from ingestion_runs',
    )
    expect(runs.rows).toEqual([
      { trigger: 'schedule', dedup_key: `schedule:public:${sourceId}:fake/1:2026-09-28` },
    ])
    const audits = await f.database.client.query<{ actor_source: string; action: string }>(
      "select actor_source,action from audit_events where action like 'ingestion.%'",
    )
    expect(audits.rows).toEqual([{ actor_source: 'catalog_cron', action: 'ingestion.completed' }])
  })

  it('I2는 가격 편집 권한으로 수집을 실행해 결과를 반환하고, 같은 멱등 키의 재전송은 같은 실행을 반환한다', async () => {
    // Arrange
    f.setActor(PUBLISHER)
    const key = randomUUID()
    const request = () =>
      callRoute(routes().I2, f.request('/api/ingestion/runs', 'POST', { sourceId }, key))

    // Act
    const created = await request()
    const replayed = await request()

    // Assert
    expect(created).toMatchObject({ status: 201, body: { status: 'completed', pageCount: 3 } })
    const runId = (created.body as { runId: string }).runId
    expect(replayed).toMatchObject({ status: 200, body: { runId, duplicate: true } })
    expect(await statusOf(runId)).toEqual({ status: 'completed', trigger: 'manual' })
    expect(connector.calls).toEqual([null, 'p2', 'p3'])
  })

  it('I2는 권한이 없으면 403이고, 자동 수집을 등록하지 않은 출처는 422다', async () => {
    // Arrange
    const manual = randomUUID()
    await f.database.client.query(
      `insert into catalog_sources (id,kind,scope_key,connector_type,parser_version,enabled,freshness_hours)
       values ($1,'price','public','manual_upload','price-file/1',true,24)`,
      [manual],
    )

    // Act
    const denied = await callRoute(
      routes().I2,
      f.request('/api/ingestion/runs', 'POST', { sourceId }),
    )
    f.setActor(PUBLISHER)
    const notCollectable = await callRoute(
      routes().I2,
      f.request('/api/ingestion/runs', 'POST', { sourceId: manual }),
    )

    // Assert
    expect(denied.status).toBe(403)
    expect(notCollectable).toMatchObject({ status: 422, body: { code: 'VALIDATION_FAILED' } })
  })

  it('I5는 partial 실행을 저장한 커서부터 재개하고, 완료한 실행은 다시 수집하지 않는다', async () => {
    // Arrange
    f.setActor(PUBLISHER)
    connector = new FakeConnector({ ...PAGES, p2: new Error('중단') })
    const created = await callRoute(
      routes().I2,
      f.request('/api/ingestion/runs', 'POST', { sourceId }),
    )
    const runId = (created.body as { runId: string }).runId
    connector = new FakeConnector(PAGES)
    const resume = () =>
      callRoute(routes().I5, f.request(`/api/ingestion/runs/${runId}/resume`, 'POST', {}), {
        runId,
      })

    // Act
    const resumed = await resume()
    const again = await resume()

    // Assert
    expect(created.body).toMatchObject({ status: 'partial', pageCount: 1 })
    expect(resumed).toMatchObject({ status: 200, body: { status: 'completed', pageCount: 3 } })
    expect(again).toMatchObject({ status: 200, body: { status: 'completed' } })
    expect(connector.calls).toEqual(['p2', 'p3'])
  })
})
