import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createServerContainer } from '@/infrastructure/config/server-container'
import { createPublishedCatalogRoutes } from '@/infrastructure/http/routes/published-catalog'
import { createProjectHttpFixture } from '../../support/project-http'
import { callRoute } from '../../support/http'
import { ORG_ID, SECOND_ORG_ID, SECOND_USER_ID } from '../../support/platform-db'

describe('공개 발행 목록과 조직 계약 목록(P1·P14)', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  let routes: ReturnType<typeof createPublishedCatalogRoutes>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
    const container = createServerContainer(
      {
        DATABASE_URL: 'postgresql://postgres@localhost:5433/postgres?sslmode=disable',
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
        CLERK_SECRET_KEY: 'sk_test_fixture',
      },
      { database: f.database.db, log: () => undefined },
    )
    routes = createPublishedCatalogRoutes(container, f.deps)
  })
  afterEach(async () => f?.database.close())

  it('수집 가격 조회는 공개 자료만 장기 캐시하며 조직 경로는 구성원 자격을 요구한다', async () => {
    f.setActor({ kind: 'anonymous' })
    const result = await callRoute(
      routes.P17,
      f.request('/api/catalog/releases/2026-06-workbook/prices'),
      { releaseId: '2026-06-workbook' },
    )
    expect(result.status).toBe(200)
    expect(result.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect(result.body).toMatchObject({
      releaseId: '2026-06-workbook',
      scope: { kind: 'public' },
      observations: expect.any(Array),
      contentHash: expect.stringMatching(/^[a-f0-9]{64}$/),
    })
    const privateResult = await callRoute(
      routes.P18,
      f.request(`/api/organizations/${ORG_ID}/contracts/2026-06-workbook/prices`),
      { organizationId: ORG_ID, releaseId: '2026-06-workbook' },
    )
    expect(privateResult.status).toBe(401)
    expect(privateResult.headers.get('cache-control')).toBe('no-store')
  })

  it('P1은 익명 조회를 허용하며 현재 버전의 상태를 no-store로 반환한다', async () => {
    f.setActor({ kind: 'anonymous' })
    const result = await callRoute(routes.P1, f.request('/api/catalog/releases'))
    expect(result.status).toBe(200)
    expect(result.headers.get('cache-control')).toBe('no-store')
    expect(result.body).toMatchObject({
      currentReleaseId: '2026-06-workbook',
      items: [{ scope: { kind: 'public' }, isCurrent: true }],
      nextCursor: null,
    })
  })

  it('P14는 활성 구성원에게 현재 계약이 없는 상태를 반환하며 다른 조직을 숨긴다', async () => {
    await f.role('viewer')
    const call = (organizationId: string) =>
      callRoute(routes.P14, f.request('/api/organizations/' + organizationId + '/contracts'), {
        organizationId,
      })
    const own = await call(ORG_ID)
    expect(own.status).toBe(200)
    expect(own.headers.get('cache-control')).toBe('private, no-store')
    expect(own.body).toEqual({ currentReleaseId: null, items: [], nextCursor: null })
    expect((await call(SECOND_ORG_ID)).status).toBe(404)
    await f.database.client.query(
      "update memberships set status='removed',removed_at=now() where organization_id=$1 and user_id=$2",
      [ORG_ID, SECOND_USER_ID],
    )
    expect((await call(ORG_ID)).status).toBe(404)
  })

  it('P14의 익명·미등록 접근과 잘못된 조직 ID를 거부한다', async () => {
    f.setActor({ kind: 'anonymous' })
    const call = (id: string) =>
      callRoute(routes.P14, f.request('/api/organizations/' + id + '/contracts'), {
        organizationId: id,
      })
    expect((await call(ORG_ID)).status).toBe(401)
    f.setActor({ kind: 'registration_required', clerkUserId: 'clerk-new' })
    expect((await call(ORG_ID)).body).toMatchObject({ code: 'ACCOUNT_NOT_READY' })
    await f.role('viewer')
    expect((await call('not-uuid')).status).toBe(404)
  })

  it('P2는 공개 버전의 불변 원문·모델 목록·manifest와 해시를 익명에게 장기 캐시로 반환하고, 없는 버전은 404다', async () => {
    // Arrange
    f.setActor({ kind: 'anonymous' })
    const call = (releaseId: string) =>
      callRoute(routes.P2, f.request('/api/catalog/releases/' + releaseId + '/data'), {
        releaseId,
      })

    // Act
    const found = await call('2026-06-workbook')
    const missing = await call('pub-20990101-missing')

    // Assert
    expect(found.status).toBe(200)
    expect(found.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect(found.body).toMatchObject({
      releaseId: '2026-06-workbook',
      scope: { kind: 'public' },
      releaseDocument: { releaseId: '2026-06-workbook' },
      contentHashes: { release: expect.stringMatching(/^[0-9a-f]{64}$/) },
    })
    expect(missing.status).toBe(404)
    expect(missing.headers.get('cache-control')).toBe('no-store')
  })

  it('P15는 같은 조직의 계약 자료만 반환하고, 공개 버전·다른 조직·익명은 거부한다', async () => {
    // Arrange
    const call = (organizationId: string, releaseId: string) =>
      callRoute(
        routes.P15,
        f.request(`/api/organizations/${organizationId}/contracts/${releaseId}/data`),
        { organizationId, releaseId },
      )

    // Act and Assert
    f.setActor({ kind: 'anonymous' })
    expect((await call(ORG_ID, '2026-06-workbook')).status).toBe(401)
    await f.role('viewer')
    const publicRelease = await call(ORG_ID, '2026-06-workbook')
    expect(publicRelease.status).toBe(404)
    expect(publicRelease.headers.get('cache-control')).toBe('no-store')
    expect((await call(SECOND_ORG_ID, '2026-06-workbook')).status).toBe(404)
  })

  it('P16은 현재 공개 버전과 그 버전을 기반으로 선택할 수 있는 조직 계약·정책을 no-store로 반환한다', async () => {
    // Arrange
    await f.role('viewer')
    const call = (organizationId: string, query = '') =>
      callRoute(
        routes.P16,
        f.request(`/api/organizations/${organizationId}/catalog/current${query}`),
        { organizationId },
      )

    // Act
    const own = await call(ORG_ID)
    const explicit = await call(ORG_ID, '?publicReleaseId=2026-06-workbook')

    // Assert
    expect(own.status).toBe(200)
    expect(own.headers.get('cache-control')).toBe('private, no-store')
    expect(own.body).toEqual({
      publicRelease: expect.objectContaining({ releaseId: '2026-06-workbook' }),
      currentContractReleaseId: null,
      contracts: [],
      policies: ['public_only'],
    })
    expect(explicit.body).toEqual(own.body)
    expect((await call(ORG_ID, '?publicReleaseId=bad id')).status).toBe(422)
    expect((await call(SECOND_ORG_ID)).status).toBe(404)
  })

  it.each([
    '?limit=0',
    '?limit=101',
    '?limit=1.5',
    '?includeWithdrawn=yes',
    '?cursor=invalid',
    '?scope=organization',
  ])('P1의 잘못된 목록 조건 %s를 거부한다', async (query) => {
    const result = await callRoute(routes.P1, f.request('/api/catalog/releases' + query))
    expect(result.status).toBe(422)
    expect(result.headers.get('cache-control')).toBe('no-store')
  })
})
