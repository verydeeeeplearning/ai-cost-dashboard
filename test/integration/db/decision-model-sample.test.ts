import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { valueOrThrow } from '@/application/errors'
import { LoadReferenceRelease } from '@/application/platform/catalog/load-reference-release'
import { createContainer } from '@/infrastructure/config/container'
import { createServerContainer } from '@/infrastructure/config/server-container'
import { runDatabaseSetup } from '@/infrastructure/db/deploy-run'
import { DbCatalogPublicationRepository } from '@/infrastructure/db/repositories/db-catalog-publication-repository'
import { DrizzleReferenceReleaseStore } from '@/infrastructure/db/repositories/reference-release-store'
import { createCatalogModelsRoute } from '@/infrastructure/http/routes/catalog'
import { HttpReferenceData } from '@/infrastructure/reference-data/http-reference-data'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { BundledReferenceReleaseParser } from '@/infrastructure/parsers/reference-release-parser'
import {
  loadModelSampleCatalog,
  modelSampleRelease,
} from '@/infrastructure/reference-data/bundled-model-sample'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import { callRoute } from '../../support/http'

const ID = '2026-10-01-model-identity-sample'
const ORIGINAL = '2026-06-workbook'

describe('무료 원본 신모델 표본의 지정 버전 조회', () => {
  let database: TestDatabase
  beforeEach(async () => {
    database = await createTestDatabase()
    await runDatabaseSetup(database.db, async () => {})
  })
  afterEach(async () => database.close())

  it('번들과 모델 API에서 구버전·신버전을 함께 읽고 미확인 모델에는 계산 대안을 만들지 않는다', async () => {
    const container = createContainer()
    const bundled = valueOrThrow(await container.listModelCatalog.execute({ releaseId: ID }))
    const server = createServerContainer(
      { DATABASE_URL: 'postgresql://postgres@localhost:5433/postgres?sslmode=disable' },
      { database: database.db, log: () => {} },
    )
    const response = await callRoute(
      createCatalogModelsRoute(server),
      new Request(`http://localhost/api/catalog/models?releaseId=${ID}`),
    )
    expect(response.status).toBe(200)
    expect(response.body).toEqual(bundled)
    const fallback = createContainer({
      catalogMode: 'http',
      fetchJson: async () => ({ status: 503, body: {} }),
    })
    expect(valueOrThrow(await fallback.listModelCatalog.execute({ releaseId: ID }))).toEqual(
      bundled,
    )
    expect(
      await fallback.listModelCatalog.execute({ releaseId: 'missing-sample-version' }),
    ).toMatchObject({ ok: false, error: { code: 'REFERENCE_DATA_UNAVAILABLE' } })
    const old = valueOrThrow(await container.listModelCatalog.execute({ releaseId: ORIGINAL }))
    expect(bundled.models).toHaveLength(old.models.length + 2)
    expect(
      bundled.models.filter((model) => !old.models.some((entry) => entry.id === model.id)),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'GPT-6.1 Sol',
          qualityTier: null,
          weights: null,
          options: [],
        }),
        expect.objectContaining({
          name: 'Claude Sonnet 5.5',
          qualityTier: null,
          weights: null,
          options: [],
        }),
      ]),
    )
  })

  it('새 파일을 초기 적재해도 기존 포인터·원문을 보존하고 HTTP는 같은 ID와 내용 해시를 사용한다', async () => {
    const reader = new DbCatalogPublicationRepository(database.db)
    const old = await reader.readData(ORIGINAL)
    const sample = await reader.readData(ID)
    const result = await runDatabaseSetup(database.db, async () => {})
    expect(result.status).toBe('unchanged')
    expect(
      (
        await database.client.query(
          'select current_release_id,generation from catalog_release_heads',
        )
      ).rows,
    ).toEqual([{ current_release_id: ORIGINAL, generation: 1 }])
    expect((await reader.readData(ORIGINAL)).contentHashes).toEqual(old.contentHashes)
    const http = new HttpReferenceData({
      hasher: new Sha256Hasher(),
      fetchJson: async (path) => ({
        status: 200,
        body: path.endsWith('/prices')
          ? await reader.readPriceObservations(ID)
          : { releaseId: ID, ...sample },
      }),
    })
    expect((await http.getRelease(ID)).releaseId).toBe(ID)
    expect((await http.getCatalog(ID)).models).toHaveLength(36)
    const altered = {
      releaseId: ID,
      ...sample,
      contentHashes: { ...sample.contentHashes, catalog: 'f'.repeat(64) },
    }
    await expect(
      new HttpReferenceData({
        hasher: new Sha256Hasher(),
        fetchJson: async () => ({ status: 200, body: altered }),
      }).getCatalog(ID),
    ).rejects.toMatchObject({ code: 'REFERENCE_DATA_INVALID' })
  })

  it('같은 표본 ID의 다른 내용은 적재하지 않고 이전 해시·포인터를 보존한다', async () => {
    const reader = new DbCatalogPublicationRepository(database.db)
    const before = await reader.readData(ID)
    const result = await new LoadReferenceRelease({
      store: new DrizzleReferenceReleaseStore(database.db),
      parser: new BundledReferenceReleaseParser(),
      hasher: new Sha256Hasher(),
    }).execute({
      releaseDocument: { ...modelSampleRelease, title: '다른 내용' },
      catalogDocument: await loadModelSampleCatalog(),
      isDefault: true,
    })
    expect(result).toMatchObject({ ok: false, error: { code: 'REFERENCE_DATA_CONFLICT' } })
    expect((await reader.readData(ID)).contentHashes).toEqual(before.contentHashes)
    expect(
      (await database.client.query('select current_release_id from catalog_release_heads')).rows,
    ).toEqual([{ current_release_id: ORIGINAL }])
  })
})
