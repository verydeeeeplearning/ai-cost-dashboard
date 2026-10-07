import { randomUUID } from 'node:crypto'
import { beforeEach, afterEach, describe, it, expect } from 'vitest'
import { createEnterpriseObservationRoutes } from '@/infrastructure/http/routes/enterprise-observations-api'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { callRoute } from '../../support/http'
import {
  createObservationFixture,
  observationContext,
  observationMeasurementFields,
  observationDefinition,
} from '../../support/enterprise-observations'
import { ORG_ID, USER_ID } from '../../support/platform-db'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
let f: Awaited<ReturnType<typeof createObservationFixture>>,
  routes: ReturnType<typeof createEnterpriseObservationRoutes>
let logs: string[] = []
const request = (path: string, method = 'GET', body?: unknown, key = randomUUID()) =>
  new Request(`https://example.test${path}`, {
    method,
    headers:
      method === 'GET'
        ? {}
        : {
            Origin: 'https://example.test',
            Authorization: 'Bearer fixture-token',
            'Content-Type': 'application/json',
            'Idempotency-Key': key,
          },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
beforeEach(async () => {
  logs = []
  f = await createObservationFixture()
  const parsed = parsePlatformConfig({
    DATABASE_URL: 'postgresql://postgres@localhost:3183/postgres?sslmode=disable',
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
    CLERK_SECRET_KEY: 'sk_test_fixture',
  })
  if (!parsed.ok) throw new Error()
  routes = createEnterpriseObservationRoutes({
    ...f.dependencies,
    config: parsed.config,
    requestId: randomUUID,
    now: () => 1,
    requestNow: () => observationContext.now,
    log: (line) => {
      logs.push(line)
    },
    currentActor: { current: async () => observationContext.actor },
    idempotency: {
      store: new DrizzleIdempotencyStore(f.database.db as unknown as PlatformDatabase),
      unitOfWork: f.unitOfWork,
      hasher: f.dependencies.hasher,
    },
  })
})
afterEach(async () => {
  await f?.close()
})
describe('관측 HTTP factory 실제 DB·멱등', () => {
  it('실적 읽기 없는 editor의 비민감 가치 초안은 저장·반복 응답이 동일하다', async () => {
    await f.database.client.query(
      "update memberships set roles=array['editor']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    const body = {
      dataMode: 'demo',
      expectedRevisionId: null,
      expectedGeneration: 0,
      fields: {
        recordKind: 'value_claim',
        serviceId: observationDefinition.serviceId,
        period: observationDefinition.period,
        currency: 'KRW',
        recognitionBasis: 'period_cost',
        scopeKey: 'tca',
        kind: 'potential_labor',
        amount: '100',
        effectKey: 'draft-effect',
        duplicateResolution: 'unresolved',
        state: 'draft',
        evidenceRevisionIds: [],
        adjustments: [],
        syntheticDependency: true,
      },
    }
    const key = randomUUID()
    const first = await callRoute(routes.observationRevise, request('/api/x', 'POST', body, key), {
      organizationId: ORG_ID,
    })
    expect(first.status).toBe(201)
    const replay = await callRoute(routes.observationRevise, request('/api/x', 'POST', body, key), {
      organizationId: ORG_ID,
    })
    expect(replay.status).toBe(201)
    expect(replay.body).toEqual(first.body)
    expect(
      (
        await f.database.client.query(
          "select * from observation_revisions where record_kind='value_claim'",
        )
      ).rows,
    ).toHaveLength(1)
    await f.database.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    expect(
      (
        await callRoute(routes.observationRevise, request('/api/x', 'POST', body, key), {
          organizationId: ORG_ID,
        })
      ).status,
    ).toBe(403)
  })
  it('반복 preview는 같은 응답이며 권리 회수 후 replay는403이다', async () => {
    const fields = observationMeasurementFields(),
      body = {
        dataMode: 'demo',
        fields,
        sourceText: f.sourceText,
        sourceLocation: 'fixture/outcome.json',
      },
      key = randomUUID(),
      path = '/api/organizations/x/enterprise/measurement-imports'
    const first = await callRoute(routes.measurementPreview, request(path, 'POST', body, key), {
      organizationId: ORG_ID,
    })
    expect(first.status).toBe(201)
    const replay = await callRoute(routes.measurementPreview, request(path, 'POST', body, key), {
      organizationId: ORG_ID,
    })
    expect(replay.body).toEqual(first.body)
    expect((await f.database.client.query('select * from measurement_imports')).rows).toHaveLength(
      1,
    )
    f.setRightsRevoked(true)
    const revoked = await callRoute(routes.measurementPreview, request(path, 'POST', body, key), {
      organizationId: ORG_ID,
    })
    expect(revoked.status).toBe(403)
    const importId = (first.body as { import: { id: string } }).import.id
    const read = await callRoute(routes.measurementRead, request('/api/x?dataMode=demo'), {
      organizationId: ORG_ID,
      importId,
    })
    expect(read.status).toBe(200)
    f.setReadRevoked(true)
    const readRevoked = await callRoute(routes.measurementRead, request('/api/x?dataMode=demo'), {
      organizationId: ORG_ID,
      importId,
    })
    expect(readRevoked.status).toBe(403)
  })
  it('미리보기 이후 DB 권한 회수는 confirm을 차단한다', async () => {
    await f.database.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    const response = await callRoute(
      routes.measurementPreview,
      request('/api/organizations/x/enterprise/measurement-imports', 'POST', {
        dataMode: 'demo',
        fields: observationMeasurementFields(),
        sourceText: f.sourceText,
        sourceLocation: 'fixture/outcome.json',
      }),
      { organizationId: ORG_ID },
    )
    expect(response.status).toBe(403)
    expect((await f.database.client.query('select * from measurement_imports')).rows).toHaveLength(
      0,
    )
  })
  it('추가 body 필드·중복 query·Same-Origin 위반은 거부한다', async () => {
    const response = await callRoute(
      routes.measurementPreview,
      request('/api/x', 'POST', {
        dataMode: 'demo',
        fields: observationMeasurementFields(),
        sourceText: f.sourceText,
        sourceLocation: 'fixture/outcome.json',
        financeConfirmed: true,
      }),
      { organizationId: ORG_ID },
    )
    expect(response.status).toBe(400)
    const query = await callRoute(
      routes.measurementRead,
      request('/api/x?dataMode=demo&dataMode=customer'),
      { organizationId: ORG_ID, importId: randomUUID() },
    )
    expect(query.status).toBe(400)
    const badOrigin = new Request('https://example.test/api/x', {
      method: 'POST',
      headers: {
        Origin: 'https://evil.test',
        Authorization: 'Bearer fixture-token',
        'Content-Type': 'application/json',
        'Idempotency-Key': randomUUID(),
      },
      body: JSON.stringify({
        dataMode: 'demo',
        fields: observationMeasurementFields(),
        sourceText: f.sourceText,
        sourceLocation: 'fixture/outcome.json',
      }),
    })
    expect(
      (await callRoute(routes.measurementPreview, badOrigin, { organizationId: ORG_ID })).status,
    ).toBe(403)
  })
  it('GET 읽기는 private no-store이며 감사/자료 변경이 없다', async () => {
    const p = await callRoute(
      routes.measurementPreview,
      request('/api/x', 'POST', {
        dataMode: 'demo',
        fields: observationMeasurementFields(),
        sourceText: f.sourceText,
        sourceLocation: 'fixture/outcome.json',
      }),
      { organizationId: ORG_ID },
    )
    const id = (p.body as { import: { id: string } }).import.id
    const read = await callRoute(routes.measurementRead, request('/api/x?dataMode=demo'), {
      organizationId: ORG_ID,
      importId: id,
    })
    expect(read.status).toBe(200)
    expect(read.headers.get('Cache-Control')).toBe('private, no-store')
    expect(
      (await f.database.client.query('select * from observation_test_events')).rows,
    ).toHaveLength(1)
  })
  it('감사 실패가 HTTP에서도 rollback되며 민감 원문을 로그로 내보내지 않는다', async () => {
    f.setAuditFailure(true)
    const response = await callRoute(
      routes.measurementPreview,
      request('/api/x', 'POST', {
        dataMode: 'demo',
        fields: observationMeasurementFields(),
        sourceText: f.sourceText,
        sourceLocation: 'fixture/outcome.json',
      }),
      { organizationId: ORG_ID },
    )
    expect(response.status).toBe(500)
    expect(logs.join('')).not.toContain(f.sourceText)
    expect((await f.database.client.query('select * from measurement_imports')).rows).toHaveLength(
      0,
    )
  })
})
