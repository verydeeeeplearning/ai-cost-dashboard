import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { valueOrThrow } from '@/application/errors'
import { ListModelCatalog } from '@/application/use-cases/list-model-catalog'
import { LoadReferenceRelease } from '@/application/platform/catalog/load-reference-release'
import {
  createServerContainer,
  type ServerContainer,
} from '@/infrastructure/config/server-container'
import { DrizzleReferenceReleaseStore } from '@/infrastructure/db/repositories/reference-release-store'
import {
  createCatalogModelsRoute,
  createCatalogReleaseRoute,
  createCurrentCatalogRoute,
} from '@/infrastructure/http/routes/catalog'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { BundledReferenceReleaseParser } from '@/infrastructure/parsers/reference-release-parser'
import {
  createBundledBenchmarkRepository,
  createBundledCandidateRepository,
} from '@/infrastructure/reference-data/bundled-benchmarks'
import { JsonModelCatalogRepository } from '@/infrastructure/reference-data/json-model-catalog-repository'
import { JsonReferenceDataRepository } from '@/infrastructure/reference-data/json-reference-data-repository'
import workbookCatalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import { callRoute } from '../../support/http'
import { seedPlatformIdentity, ORG_ID } from '../../support/platform-db'

const RELEASE_ID = workbookRelease.releaseId
const DB_ENV = { DATABASE_URL: 'postgresql://postgres@localhost:5433/postgres?sslmode=disable' }

describe('공개 기준정보 API(A2~A4)', () => {
  let database: TestDatabase
  let container: ServerContainer

  beforeEach(async () => {
    database = await createTestDatabase()
    valueOrThrow(
      await new LoadReferenceRelease({
        store: new DrizzleReferenceReleaseStore(database.db),
        parser: new BundledReferenceReleaseParser(),
        hasher: new Sha256Hasher(),
      }).execute({
        releaseDocument: workbookRelease,
        catalogDocument: workbookCatalog,
        isDefault: true,
      }),
    )
    container = createServerContainer(DB_ENV, { database: database.db, log: () => {} })
  })

  afterEach(async () => {
    await database.close()
  })

  it('A2는 현재 포인터의 요약과 내용 해시, 현재 자료 묶음 ID를 60초 공유 캐시로 반환한다(2D 6-1)', async () => {
    const response = await callRoute(
      createCurrentCatalogRoute(container),
      new Request('http://localhost:3000/api/catalog/current'),
    )

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('public, no-cache')
    expect(response.headers.get('cdn-cache-control')).toContain('s-maxage=60')
    expect(response.headers.get('cdn-cache-control')).toContain('stale-while-revalidate')
    expect(response.body).toMatchObject({
      releaseId: RELEASE_ID,
      data: {
        priceReleaseId: RELEASE_ID,
        benchmarkSnapshotId: 'inferencex-2026-09-29',
        gpuPriceCatalogId: 'gpu-prices-2026-10',
        modelPerformanceSnapshotId: 'epoch-2026-09-30',
        exchangeRateRevisionId: `release:${RELEASE_ID}`,
        source: 'published',
        fallbackReason: null,
      },
      generation: 1,
      title: workbookRelease.title,
      priceAsOf: workbookRelease.priceAsOf,
      verification: workbookRelease.verification,
      contentHash: '160fe2268ada95add0d961b9fcf052e9c2567d617e1a8b9ccc684dc7fcea32cc',
    })
    expect((response.body as { loadedAt: string }).loadedAt).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/,
    )
  })

  it('A3은 릴리스 요약을 반환하고, 없는 릴리스는 404 RELEASE_NOT_FOUND다', async () => {
    const route = createCatalogReleaseRoute(container)
    const request = (id: string) => new Request(`http://localhost:3000/api/catalog/releases/${id}`)

    const found = await callRoute(route, request(RELEASE_ID), { releaseId: RELEASE_ID })
    const missing = await callRoute(route, request('missing-release'), {
      releaseId: 'missing-release',
    })

    expect(found.status).toBe(200)
    expect(found.headers.get('cache-control')).toBe('public, max-age=3600, s-maxage=86400')
    expect(found.body).toMatchObject({
      releaseId: RELEASE_ID,
      scope: 'public',
      currency: 'USD',
      status: 'published',
      contentHash: '160fe2268ada95add0d961b9fcf052e9c2567d617e1a8b9ccc684dc7fcea32cc',
      workloadSets: [{ id: 'enterprise' }, { id: 'tasks' }],
      deploymentOptionCount: 13,
      exchangeRates: [{ currency: 'KRW' }],
    })
    expect(missing.status).toBe(404)
    expect(missing.body).toMatchObject({ code: 'RELEASE_NOT_FOUND' })
    expect(missing.headers.get('cache-control')).toBe('no-store')
  })

  it('A2는 사람의 포인터 변경으로 선택한 버전과 같은 generation을 함께 반환한다', async () => {
    const releaseId = 'published-new'
    valueOrThrow(
      await new LoadReferenceRelease({
        store: new DrizzleReferenceReleaseStore(database.db),
        parser: new BundledReferenceReleaseParser(),
        hasher: new Sha256Hasher(),
      }).execute({
        releaseDocument: { ...workbookRelease, releaseId },
        catalogDocument: { ...workbookCatalog, releaseId },
        isDefault: false,
      }),
    )
    await database.client.query(
      "update catalog_release_heads set current_release_id=$1,generation=generation+1 where scope_key='public'",
      [releaseId],
    )
    const result = await callRoute(
      createCurrentCatalogRoute(container),
      new Request('http://localhost:3000/api/catalog/current'),
    )
    expect(result.body).toMatchObject({ releaseId, generation: 2 })
  })

  it('A4는 2A 모델 목록 DTO와 같은 구조를 반환하고, 자체 운영 후보와 측정 출처를 포함한다', async () => {
    const jsonReferenceData = new JsonReferenceDataRepository([workbookRelease], RELEASE_ID)
    const jsonCatalogs = new JsonModelCatalogRepository({
      [RELEASE_ID]: async () => workbookCatalog,
    })
    const expected = valueOrThrow(
      await new ListModelCatalog({
        referenceData: jsonReferenceData,
        catalogs: jsonCatalogs,
        benchmarks: createBundledBenchmarkRepository(),
        candidates: createBundledCandidateRepository(),
      }).execute(),
    )

    const response = await callRoute(
      createCatalogModelsRoute(container),
      new Request('http://localhost:3000/api/catalog/models'),
    )

    expect(response.status).toBe(200)
    expect(response.body).toEqual(expected)
    expect(expected.selfHostCandidates).toHaveLength(4)
    expect(response.headers.get('cache-control')).toBe('no-store')
  })

  it('플랫폼 설정이 없으면, A2~A4는 503 PLATFORM_NOT_CONFIGURED다', async () => {
    const unconfigured = createServerContainer({}, { log: () => {} })
    const routes = [
      [createCurrentCatalogRoute(unconfigured), '/api/catalog/current', {}],
      [
        createCatalogReleaseRoute(unconfigured),
        `/api/catalog/releases/${RELEASE_ID}`,
        { releaseId: RELEASE_ID },
      ],
      [createCatalogModelsRoute(unconfigured), '/api/catalog/models', {}],
    ] as const

    for (const [route, path, params] of routes) {
      const response = await callRoute(route, new Request(`http://localhost:3000${path}`), params)
      expect(response.status).toBe(503)
      expect(response.body).toMatchObject({ code: 'PLATFORM_NOT_CONFIGURED' })
    }
  })

  it('기본 릴리스 표시가 없으면, A2는 503 STORAGE_UNAVAILABLE이다', async () => {
    await database.close()
    database = await createTestDatabase()
    container = createServerContainer(DB_ENV, { database: database.db, log: () => {} })

    const response = await callRoute(
      createCurrentCatalogRoute(container),
      new Request('http://localhost:3000/api/catalog/current'),
    )

    expect(response.status).toBe(503)
    expect(response.body).toMatchObject({ code: 'STORAGE_UNAVAILABLE' })
  })

  it('조직 범위 릴리스는 익명 릴리스 요약과 모델 목록 API에서 반환하지 않는다', async () => {
    const organizationReleaseId = 'organization-release'
    await seedPlatformIdentity(database)
    await database.client.transaction(async (tx) => {
      await tx.query(
        `insert into reference_releases
         (id, scope, organization_id, title, currency, price_as_of, verification, status,
          is_default, content, content_hash, loaded_by_source)
       values ($1, 'organization', $2, '조직 기준정보', 'USD', '2026-06', 'unverified',
               'published', false, $3::jsonb, $4, 'bundle')`,
        [
          organizationReleaseId,
          ORG_ID,
          JSON.stringify({ ...workbookRelease, releaseId: organizationReleaseId }),
          'a'.repeat(64),
        ],
      )
      await tx.query(
        `insert into model_catalogs (release_id, content, content_hash)
       values ($1, $2::jsonb, $3)`,
        [
          organizationReleaseId,
          JSON.stringify({ ...workbookCatalog, releaseId: organizationReleaseId }),
          'b'.repeat(64),
        ],
      )
    })

    const release = await callRoute(
      createCatalogReleaseRoute(container),
      new Request(`http://localhost:3000/api/catalog/releases/${organizationReleaseId}`),
      { releaseId: organizationReleaseId },
    )
    const models = await callRoute(
      createCatalogModelsRoute(container),
      new Request(`http://localhost:3000/api/catalog/models?releaseId=${organizationReleaseId}`),
    )
    const current = await callRoute(
      createCurrentCatalogRoute(container),
      new Request('http://localhost:3000/api/catalog/current'),
    )

    expect(current.status).toBe(200)
    expect(current.body).toMatchObject({ releaseId: RELEASE_ID })
    expect(release.status).toBe(404)
    expect(release.body).toMatchObject({ code: 'RELEASE_NOT_FOUND' })
    expect(models.status).toBe(404)
    expect(models.body).toMatchObject({ code: 'RELEASE_NOT_FOUND' })
  })

  it('Authorization 머리글이 있는 기준정보 응답은 공개 캐시를 허용하지 않는다', async () => {
    const request = (path: string) =>
      new Request(`http://localhost:3000${path}`, {
        headers: { Authorization: 'Bearer test-token' },
      })
    const responses = await Promise.all([
      callRoute(createCurrentCatalogRoute(container), request('/api/catalog/current')),
      callRoute(
        createCatalogReleaseRoute(container),
        request(`/api/catalog/releases/${RELEASE_ID}`),
        { releaseId: RELEASE_ID },
      ),
      callRoute(createCatalogModelsRoute(container), request('/api/catalog/models')),
    ])

    expect(responses.map(({ status }) => status)).toEqual([200, 200, 200])
    expect(responses.map(({ headers }) => headers.get('cache-control'))).toEqual([
      'no-store',
      'no-store',
      'no-store',
    ])
  })
})
