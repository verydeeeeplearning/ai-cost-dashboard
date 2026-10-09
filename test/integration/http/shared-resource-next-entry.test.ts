import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type { ServerContainer } from '@/infrastructure/config/server-container'
import { createServerContainer } from '@/infrastructure/config/server-container'
import { createSharedResourceProductionFixture } from '../../support/shared-resource-production'

const injected = vi.hoisted(() => ({
  db: null as PlatformDatabase | null,
  container: null as ServerContainer | null,
}))
vi.mock('@/infrastructure/db/client', async (original) => ({
  ...(await original<typeof import('@/infrastructure/db/client')>()),
  getDatabase: () => {
    if (!injected.db) throw Error('정식 memory DB 필요')
    return { ok: true, db: injected.db }
  },
}))
vi.mock('@/infrastructure/config/server-container', async (original) => ({
  ...(await original<typeof import('@/infrastructure/config/server-container')>()),
  getServerContainer: () => {
    if (!injected.container) throw Error('합성 container 필요')
    return injected.container
  },
}))

describe('공유자원 실제 Next entry→실제 composition→동일 tx 저장', () => {
  let f: Awaited<ReturnType<typeof createSharedResourceProductionFixture>>
  let entry: typeof import('@/app/api/organizations/[organizationId]/enterprise/shared-resource-ledgers/route'),
    preview: typeof import('@/app/api/organizations/[organizationId]/enterprise/shared-resource-ledgers/preview/route'),
    read: typeof import('@/app/api/organizations/[organizationId]/enterprise/shared-resource-ledgers/[ledgerRevisionId]/route')
  beforeAll(async () => {
    f = await createSharedResourceProductionFixture()
    injected.db = f.database.db
    const container = createServerContainer(
      {
        DATABASE_URL: 'postgresql://fixture.invalid/local',
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
        CLERK_SECRET_KEY: 'sk_test_fixture',
      },
      { database: injected.db, log: () => {} },
    )
    injected.container = {
      ...container,
      identity: () => ({
        currentActor: { current: async () => f.context.actor },
        identityProvider: {
          verifiedProfile: async () => {
            throw Error('실제 인증 보류')
          },
        },
      }),
    }
    vi.stubEnv('ENTERPRISE_TCA_WRITES_ENABLED', 'true')
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(f.context.now)
    entry =
      await import('@/app/api/organizations/[organizationId]/enterprise/shared-resource-ledgers/route')
    preview =
      await import('@/app/api/organizations/[organizationId]/enterprise/shared-resource-ledgers/preview/route')
    read =
      await import('@/app/api/organizations/[organizationId]/enterprise/shared-resource-ledgers/[ledgerRevisionId]/route')
  }, 180000)
  afterAll(async () => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    injected.db = null
    injected.container = null
    await f?.database.close()
  })
  it('읽기 전용 preview와 멱등 create 및 재방문 GET을 실제 API export로 실행한다', async () => {
    for (const e of [entry, preview, read]) {
      expect(e.runtime).toBe('nodejs')
      expect(e.dynamic).toBe('force-dynamic')
    }
    const request = (body: unknown) =>
      new Request('http://localhost/api', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'http://localhost',
          authorization: 'Bearer synthetic-local',
          'Idempotency-Key': randomUUID(),
        },
        body: JSON.stringify(body),
      })
    const ctx = { params: Promise.resolve({ organizationId: f.scope.organizationId }) }
    const projected = await preview.POST(request(f.body), ctx),
      projection = await projected.json()
    expect(projected.status).toBe(200)
    expect((await f.database.client.query('select id from tca_ledgers')).rows).toHaveLength(0)
    const stored = await entry.POST(
        request({ ...f.body, previewFingerprint: projection.previewFingerprint }),
        ctx,
      ),
      body = await stored.json()
    expect(stored.status, JSON.stringify(body)).toBe(201)
    const response = await read.GET(new Request('http://localhost/api?dataMode=demo'), {
      params: Promise.resolve({
        organizationId: f.scope.organizationId,
        ledgerRevisionId: body.revision.id,
      }),
    })
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect((await response.json()).revision).toEqual(body.revision)
  })
})
