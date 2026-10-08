import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type { ServerContainer } from '@/infrastructure/config/server-container'
import type { Actor } from '@/domain/platform/access/authorize'
import type { NextRouteHandler } from '@/infrastructure/http/route'
import { createServerContainer } from '@/infrastructure/config/server-container'
import { PlatformError } from '@/application/platform/platform-errors'
import { createPortfolioStateFixture } from '../../support/portfolio-state-read'
import { SECOND_ORG_ID } from '../../support/platform-db'

const injected = vi.hoisted(() => ({
  db: null as PlatformDatabase | null,
  container: null as ServerContainer | null,
  actor: null as Actor | null,
}))
vi.mock('@/infrastructure/db/client', async (original) => ({
  ...(await original<typeof import('@/infrastructure/db/client')>()),
  getDatabase: () => {
    if (!injected.db) throw new Error('격리 migration DB 필요')
    return { ok: true, db: injected.db }
  },
}))
vi.mock('@/infrastructure/config/server-container', async (original) => ({
  ...(await original<typeof import('@/infrastructure/config/server-container')>()),
  getServerContainer: () => {
    if (!injected.container) throw new Error('합성 actor container 필요')
    return injected.container
  },
}))

describe('현재 투자 승인·예약의 실제 Next entry와 중앙 구성 등록', () => {
  let f: Awaited<ReturnType<typeof createPortfolioStateFixture>>
  let authorization: NextRouteHandler, budget: NextRouteHandler
  beforeAll(async () => {
    f = await createPortfolioStateFixture()
    injected.db = f.database.db as unknown as PlatformDatabase
    injected.actor = f.context.actor
    const original = createServerContainer(
      {
        DATABASE_URL: 'postgresql://postgres@127.0.0.1:5557/isolated_fixture?sslmode=disable',
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
        CLERK_SECRET_KEY: 'sk_test_fixture',
      },
      { database: injected.db, log: () => {} },
    )
    injected.container = {
      ...original,
      identity: () => ({
        currentActor: {
          current: async () => {
            if (!injected.actor) throw new PlatformError('UNAUTHENTICATED')
            return injected.actor
          },
        },
        identityProvider: {
          verifiedProfile: async () => {
            throw new Error('실제 인증 보류')
          },
        },
      }),
    }
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(f.time))
    const entries = await Promise.all([
      import('@/app/api/organizations/[organizationId]/enterprise/portfolios/[portfolioId]/authorizations/route'),
      import('@/app/api/organizations/[organizationId]/enterprise/portfolios/[portfolioId]/budget-links/route'),
    ])
    for (const entry of entries) {
      expect(entry.dynamic).toBe('force-dynamic')
      expect(entry.POST).toEqual(expect.any(Function))
    }
    authorization = entries[0].GET
    budget = entries[1].GET
  }, 180_000)
  afterAll(async () => {
    vi.useRealTimers()
    injected.db = null
    injected.container = null
    injected.actor = null
    await f?.database.close()
  })
  function read(
    handler: NextRouteHandler,
    segment: string,
    query = 'dataMode=demo',
    organizationId = f.scope.organizationId,
  ) {
    return handler(
      new Request(
        `https://example.test/api/organizations/${organizationId}/enterprise/portfolios/${f.identity.id}/${segment}?${query}`,
      ),
      { params: Promise.resolve({ organizationId, portfolioId: f.identity.id }) },
    )
  }
  async function snapshot() {
    return (
      await f.database.client.query(
        'select (select count(*) from audit_events) audit,(select count(*) from enterprise_portfolio_authorizations) approvals,(select count(*) from enterprise_budget_links) links,(select count(*) from budget_baselines) baselines,(select count(*) from enterprise_allocation_cash_refs) cash,(select count(*) from idempotency_keys) keys',
      )
    ).rows
  }
  it('두 실제 GET export는 승인 부재를 null로 반환하고 POST와 저장 상태를 보존한다', async () => {
    const before = await snapshot()
    const a = await read(authorization, 'authorizations'),
      b = await read(budget, 'budget-links')
    expect(a.status).toBe(200)
    expect(await a.json()).toBeNull()
    expect(b.status).toBe(200)
    expect(await b.json()).toEqual({ authorization: null, links: [], summary: null })
    expect(a.headers.get('Cache-Control')).toBe('private, no-store')
    expect(b.headers.get('Cache-Control')).toBe('private, no-store')
    expect(await snapshot()).toEqual(before)
  })
  it('실제 중앙 구성은 1000/400/100/600만과 링크의 고정 mapping identity를 대사한다', async () => {
    await f.approve()
    const linked = await f.linkBudget()
    await f.pay(linked.linked.allocationId)
    const before = await snapshot()
    const a = await read(authorization, 'authorizations')
    expect(a.status).toBe(200)
    expect(await a.json()).toMatchObject({
      id: f.authorization.id,
      evaluationRunId: f.evaluation.id,
      fingerprint: f.document.fingerprint,
    })
    const response = await read(budget, 'budget-links')
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.summary).toEqual({
      limit: { amount: '10000000', currency: 'USD' },
      limitUsed: { amount: '4000000', currency: 'USD' },
      cashPaid: { amount: '1000000', currency: 'USD' },
      remaining: { amount: '6000000', currency: 'USD' },
    })
    expect(body.links).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: linked.linked.id,
          baselineMappingRevisionId: linked.mapping.id,
          mappingRevision: expect.objectContaining({
            id: linked.mapping.id,
            entityId: linked.mapping.entityId,
          }),
        }),
      ]),
    )
    expect(JSON.stringify(body)).not.toContain('baselineMappingEvidenceTargets')
    expect(await snapshot()).toEqual(before)
  })
  it('실제 wrapper에서 중복 query·다른 조직·mode·인증 부재를 거부하고 GET이 쓰지 않는다', async () => {
    const before = await snapshot()
    expect((await read(budget, 'budget-links', 'dataMode=demo&dataMode=demo')).status).toBe(400)
    expect((await read(budget, 'budget-links', 'dataMode=customer')).status).toBe(404)
    expect(
      (await read(authorization, 'authorizations', 'dataMode=demo', SECOND_ORG_ID)).status,
    ).toBe(404)
    injected.actor = null
    expect((await read(authorization, 'authorizations')).status).toBe(401)
    expect(await snapshot()).toEqual(before)
  })
})
