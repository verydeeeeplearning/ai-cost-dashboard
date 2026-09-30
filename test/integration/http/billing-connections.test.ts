import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SourceConnectorError } from '@/application/platform/ports/source-connector'
import { billingRow } from '@/infrastructure/billing/billing-api-support'
import { EnvBillingConnectionRegistry } from '@/infrastructure/billing/connection-registry'
import { createBillingApiRoutes } from '@/infrastructure/http/routes/billing-api'
import { callRoute } from '../../support/http'
import { createProjectHttpFixture } from '../../support/project-http'
import { ORG_ID, SECOND_ORG_ID, SECOND_USER_ID } from '../../support/platform-db'

type Fixture = Awaited<ReturnType<typeof createProjectHttpFixture>>
const SECRET = 'sk-admin-super-secret-value'
const registryEntry = (alias: string, organizationId = ORG_ID, account = 'org-acme') => ({
  alias,
  organizationId,
  provider: 'openai',
  externalAccountId: account,
  credentialEnv: 'BILLING_OPENAI_ACME',
  allowedDimensions: ['project_id', 'line_item'],
})
const REGISTRY = new EnvBillingConnectionRegistry({
  BILLING_CONNECTION_REGISTRY: JSON.stringify([
    registryEntry('acme-openai'),
    registryEntry('acme-openai-2', ORG_ID, 'org-acme-2'),
    registryEntry('acme-openai-3', ORG_ID, 'org-acme-3'),
    registryEntry('other-openai', SECOND_ORG_ID, 'org-other'),
  ]),
  BILLING_OPENAI_ACME: SECRET,
})

interface Connection {
  readonly id: string
  readonly alias: string
  readonly enabled: boolean
  readonly version: number
  readonly credentialConfigured: boolean
  readonly allowedDimensions: readonly string[]
}

describe('청구 연결 API M1~M3(2C 7-5, Test 7.13)', () => {
  let f: Fixture
  let routes: ReturnType<typeof createBillingApiRoutes>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
    routes = createBillingApiRoutes({ ...f.deps, billingRegistry: REGISTRY })
  })
  afterEach(async () => f.database.close())

  const m1 = (organizationId = ORG_ID) =>
    callRoute(routes.M1, f.request(`/api/organizations/${organizationId}/billing/connections`), {
      organizationId,
    })
  const m2 = (body: unknown, organizationId = ORG_ID) =>
    callRoute(
      routes.M2,
      f.request(`/api/organizations/${organizationId}/billing/connections`, 'POST', body),
      { organizationId },
    )
  const m3 = (connectionId: string, body: unknown) =>
    callRoute(routes.M3, f.request(`/api/billing/connections/${connectionId}`, 'PATCH', body), {
      connectionId,
    })
  const create = (alias = 'acme-openai', account = 'org-acme', dims = ['project_id']) =>
    m2({ alias, externalAccountId: account, allowedDimensions: dims })

  it('등록부의 같은 조직 alias만 연결하고(201), 응답·목록·감사 기록에 키 원문과 환경 변수 이름을 넣지 않는다', async () => {
    // Act
    const created = await create()
    const listed = await m1()
    const audit = await f.database.client.query<{ details: unknown }>(
      "select details from audit_events where action='billing.connection_created'",
    )

    // Assert
    expect(created.status).toBe(201)
    expect(created.body).toMatchObject({
      alias: 'acme-openai',
      provider: 'openai',
      externalAccountId: 'org-acme',
      allowedDimensions: ['project_id'],
      enabled: true,
      version: 1,
      credentialConfigured: true,
    })
    expect((listed.body as { items: Connection[] }).items.map(({ alias }) => alias)).toEqual([
      'acme-openai',
    ])
    for (const text of [created.body, listed.body, audit.rows].map((value) =>
      JSON.stringify(value),
    )) {
      expect(text).not.toContain(SECRET)
      expect(text).not.toContain('BILLING_OPENAI_ACME')
    }
  })

  it('다른 조직·미등록 alias, 다른 계정, 허용하지 않은 차원은 422이고, 같은 alias는 409, 조직당 3번째 연결은 한도 초과다', async () => {
    // Act
    const otherOrganization = await create('other-openai', 'org-other')
    const unregistered = await create('missing-alias')
    const account = await create('acme-openai', 'org-wrong')
    const dimension = await create('acme-openai', 'org-acme', ['api_key_id'])
    await create()
    const duplicate = await create()
    await create('acme-openai-2', 'org-acme-2')
    const third = await create('acme-openai-3', 'org-acme-3')

    // Assert
    expect(otherOrganization).toMatchObject({
      status: 422,
      body: { fieldErrors: [{ code: 'CONNECTION_NOT_REGISTERED' }] },
    })
    expect(unregistered).toMatchObject({
      status: 422,
      body: { fieldErrors: [{ code: 'CONNECTION_NOT_REGISTERED' }] },
    })
    expect(account).toMatchObject({
      status: 422,
      body: { fieldErrors: [{ code: 'ACCOUNT_MISMATCH' }] },
    })
    expect(dimension).toMatchObject({
      status: 422,
      body: { fieldErrors: [{ code: 'DIMENSION_NOT_ALLOWED' }] },
    })
    expect(duplicate).toMatchObject({ status: 409, body: { code: 'BILLING_CONNECTION_CONFLICT' } })
    expect(third).toMatchObject({ status: 429, body: { code: 'QUOTA_EXCEEDED' } })
  })

  it('M4는 연결의 비용을 API 미리보기 배치로 수집하고(201), 같은 원문은 기존 배치(200)이며, 공급업체 실패는 502다', async () => {
    // Arrange
    const connection = (await create()).body as Connection
    const page = {
      evidenceUrl: 'https://api.openai.com/v1/organization/costs',
      bytes: new TextEncoder().encode('{"page":1}'),
      observedAt: new Date('2026-09-28T00:00:00.000Z'),
      metadata: { contentType: 'application/json' },
      rows: [
        billingRow(1, {
          externalAccountId: 'org-acme',
          periodStart: '2026-09-20',
          periodEnd: '2026-09-21',
          recordKind: 'cost',
          sourceRecordId: 'r1',
          costKind: 'reported_cost',
          component: 'charge',
          amount: '4',
          currency: 'USD',
        }),
      ],
      nextPage: null,
    }
    let fail = false
    const connector = {
      fetchPage: async () => {
        if (fail) throw new SourceConnectorError('SOURCE_ACCESS_DENIED', '거부', false)
        return page
      },
    }
    const syncRoutes = createBillingApiRoutes({
      ...f.deps,
      billingRegistry: REGISTRY,
      billingConnectors: { openai: connector, anthropic: connector },
    })
    const m4 = () =>
      callRoute(
        syncRoutes.M4,
        f.request(`/api/billing/connections/${connection.id}/sync`, 'POST', {
          start: '2026-09-20',
          end: '2026-09-27',
          recordKind: 'cost',
          expectedVersion: 1,
        }),
        { connectionId: connection.id },
      )

    // Act
    const first = await m4()
    const second = await m4()
    fail = true
    const failed = await m4()

    // Assert
    expect(first).toMatchObject({ status: 201, body: { import: { sourceKind: 'api' } } })
    expect(second).toMatchObject({ status: 200, body: { duplicate: true } })
    expect(failed).toMatchObject({
      status: 502,
      body: { code: 'BILLING_SOURCE_UNAVAILABLE', details: { sourceCode: 'SOURCE_ACCESS_DENIED' } },
    })
  })

  it('M3는 예상 버전이 같을 때만 활성·차원을 바꾸고, 허용하지 않은 차원은 422, 오래된 버전은 409, 다른 조직 사용자는 404다', async () => {
    // Arrange
    const connection = (await create()).body as Connection

    // Act
    const disabled = await m3(connection.id, {
      expectedVersion: 1,
      enabled: false,
      allowedDimensions: ['project_id', 'line_item'],
    })
    const stale = await m3(connection.id, { expectedVersion: 1, enabled: true })
    const notAllowed = await m3(connection.id, { expectedVersion: 2, allowedDimensions: ['model'] })
    f.setActor({
      kind: 'user',
      userId: SECOND_USER_ID,
      verifiedEmail: 'member@example.com',
      memberships: [{ organizationId: SECOND_ORG_ID, roles: ['admin'] }],
      platformRoles: [],
    })
    const outsider = await m3(connection.id, { expectedVersion: 2, enabled: true })

    // Assert
    expect(disabled).toMatchObject({
      status: 200,
      body: { enabled: false, version: 2, allowedDimensions: ['line_item', 'project_id'] },
    })
    expect(stale).toMatchObject({ status: 409, body: { code: 'BILLING_CONNECTION_CONFLICT' } })
    expect(notAllowed.status).toBe(422)
    expect(outsider.status).toBe(404)
  })
})
