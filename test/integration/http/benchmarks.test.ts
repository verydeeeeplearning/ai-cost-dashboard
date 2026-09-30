import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DbPublishedBenchmarkReader } from '@/infrastructure/db/repositories/published-benchmark-reader'
import { createServerContainer } from '@/infrastructure/config/server-container'
import { createBenchmarkRoutes } from '@/infrastructure/http/routes/benchmarks-api'
import { callRoute } from '../../support/http'
import {
  createThroughputFixture,
  THROUGHPUT_BASE_RELEASE,
  type ThroughputFixture,
} from '../../support/throughput-fixture'

const ORIGIN = 'http://localhost:3000'

describe('발행 성능 곡선 조회·선택 API(K1~K3, 2C 5-6)', () => {
  let fixture: ThroughputFixture
  let routes: ReturnType<typeof createBenchmarkRoutes>
  let releaseId: string
  let revisionId: string

  beforeEach(async () => {
    fixture = await createThroughputFixture()
    const published = await fixture.publish(THROUGHPUT_BASE_RELEASE, [
      { kind: 'candidate', candidateId: fixture.candidate.id },
    ])
    releaseId = published.result.releaseId
    revisionId = (
      await fixture.database.client.query<{ id: string }>(
        `select id from reference_revisions where kind='throughput'`,
      )
    ).rows[0]!.id
    const container = createServerContainer(
      { DATABASE_URL: 'postgresql://postgres@localhost:5433/postgres?sslmode=disable' },
      { database: fixture.database.db, log: () => undefined },
    )
    routes = createBenchmarkRoutes({
      routes: container.routes,
      reader: new DbPublishedBenchmarkReader(fixture.database.db),
    })
  })
  afterEach(async () => fixture.database.close())

  const get = (path: string) => new Request(`${ORIGIN}${path}`)
  const post = (body: unknown) =>
    new Request(`${ORIGIN}/api/benchmarks/selections`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })

  it('K1은 익명 요청에 공개 현재 버전의 곡선을 반환하고, 모델·GPU 조건으로 거른다', async () => {
    // Act
    const current = await callRoute(routes.K1, get('/api/benchmarks'))
    const byModel = await callRoute(routes.K1, get('/api/benchmarks?model=dsv4'))
    const byHardware = await callRoute(
      routes.K1,
      get(`/api/benchmarks?releaseId=${releaseId}&hardware=b200`),
    )
    const base = await callRoute(
      routes.K1,
      get(`/api/benchmarks?releaseId=${THROUGHPUT_BASE_RELEASE}`),
    )

    // Assert
    expect(current.status).toBe(200)
    expect(current.headers.get('cache-control')).toBe('no-store')
    expect(current.body).toMatchObject({
      releaseId,
      nextCursor: null,
      items: [
        {
          revisionId,
          model: 'minimaxm3',
          hardwareId: 'b200',
          points: [
            { interactivity: '40', throughput: '1500', concurrency: 64 },
            { interactivity: '200', throughput: '100', concurrency: 1 },
          ],
          evidenceIds: [fixture.evidenceId],
        },
      ],
    })
    expect(byModel.body).toMatchObject({ items: [] })
    expect(byHardware.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect((byHardware.body as { items: unknown[] }).items).toHaveLength(1)
    expect(base.body).toMatchObject({ releaseId: THROUGHPUT_BASE_RELEASE, items: [] })
  })

  it('K1은 없는 릴리스를 404로, 알 수 없는 조회 조건을 422로 거부한다', async () => {
    // Act
    const missing = await callRoute(routes.K1, get('/api/benchmarks?releaseId=pub-unknown'))
    const unknown = await callRoute(routes.K1, get('/api/benchmarks?organizationId=x'))

    // Assert
    expect(missing.status).toBe(404)
    expect(unknown.status).toBe(422)
  })

  it('K2는 발행한 곡선의 조건·측정점·근거를 반환하고, 없는 개정은 404다', async () => {
    // Act
    const found = await callRoute(routes.K2, get(`/api/benchmarks/${revisionId}`), { revisionId })
    const missing = await callRoute(routes.K2, get('/api/benchmarks/x'), {
      revisionId: randomUUID(),
    })
    const malformed = await callRoute(routes.K2, get('/api/benchmarks/x'), { revisionId: 'x' })

    // Assert
    expect(found.status).toBe(200)
    expect(found.body).toMatchObject({
      revisionId,
      measuredAt: '2026-09-01',
      selectionRule: 'pareto-frontier/max-64',
    })
    expect([missing.status, malformed.status]).toEqual([404, 404])
  })

  it('K3은 대안·업무의 곡선을 가동률로 월 환산한 계산 입력을 반환하고, 저장하지 않는다', async () => {
    // Arrange
    const before = await fixture.database.client.query(
      'select count(*)::int as n from audit_events',
    )

    // Act
    const selected = await callRoute(
      routes.K3,
      post({
        releaseId,
        optionId: 'self-host-b200',
        workloadId: 'chat',
        revisionId,
        utilization: '0.6',
        targetInteractivity: '100',
      }),
    )
    const outOfRange = await callRoute(
      routes.K3,
      post({
        releaseId,
        optionId: 'o',
        workloadId: 'w',
        revisionId,
        utilization: '0.6',
        targetInteractivity: '500',
      }),
    )
    const extra = await callRoute(
      routes.K3,
      post({
        releaseId,
        optionId: 'o',
        workloadId: 'w',
        revisionId,
        utilization: '0.6',
        price: '1',
      }),
    )

    // Assert
    expect(selected.status).toBe(200)
    expect(selected.body).toMatchObject({
      revisionId,
      throughput: { source: 'measured', measuredAt: '2026-09-01' },
      basis: { operatingPoint: 'target', targetInteractivity: '100' },
    })
    expect([outOfRange.status, extra.status]).toEqual([422, 422])
    const after = await fixture.database.client.query('select count(*)::int as n from audit_events')
    expect(after.rows).toEqual(before.rows)
  })
})
