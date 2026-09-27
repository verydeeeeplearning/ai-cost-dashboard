import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { valueOrThrow } from '@/application/errors'
import { contentHash } from '@/application/platform/catalog/content-hash'
import { LoadReferenceRelease } from '@/application/platform/catalog/load-reference-release'
import { DrizzleReferenceReleaseStore } from '@/infrastructure/db/repositories/reference-release-store'
import { createServerContainer } from '@/infrastructure/config/server-container'
import { DbReferenceDataRepository } from '@/infrastructure/db/repositories/db-reference-data-repository'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { BundledReferenceReleaseParser } from '@/infrastructure/parsers/reference-release-parser'
import {
  JsonReferenceDataRepository,
  parseReferenceRelease,
} from '@/infrastructure/reference-data/json-reference-data-repository'
import workbookCatalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { createTestDatabase, type TestDatabase } from '../../support/db'

const RELEASE_ID = workbookRelease.releaseId

describe('DB 기준정보 저장소', () => {
  let database: TestDatabase
  let repository: DbReferenceDataRepository
  const jsonRepository = new JsonReferenceDataRepository([workbookRelease], RELEASE_ID)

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
    repository = new DbReferenceDataRepository(database.db)
  })

  afterEach(async () => {
    await database.close()
  })

  it('DB 저장소의 getRelease 결과는 JSON 저장소의 결과와 깊은 비교로 같다', async () => {
    expect(await repository.getRelease(RELEASE_ID)).toEqual(
      await jsonRepository.getRelease(RELEASE_ID),
    )
  })

  it('listReleases와 getDefaultReleaseId가 JSON 저장소와 같다', async () => {
    expect(await repository.listReleases()).toEqual(await jsonRepository.listReleases())
    expect(await repository.getDefaultReleaseId()).toBe(await jsonRepository.getDefaultReleaseId())
  })

  it('없는 릴리스는 RELEASE_NOT_FOUND 오류다', async () => {
    await expect(repository.getRelease('missing-release')).rejects.toMatchObject({
      code: 'RELEASE_NOT_FOUND',
    })
  })

  it('같은 내용 해시의 두 번째 조회는 원문을 다시 변환하지 않는다', async () => {
    let conversions = 0
    const cached = new DbReferenceDataRepository(database.db, (raw) => {
      conversions += 1
      return parseReferenceRelease(raw)
    })

    const first = await cached.getRelease(RELEASE_ID)
    const second = await cached.getRelease(RELEASE_ID)

    expect(second).toBe(first)
    expect(conversions).toBe(1)
  })

  it('DB 내용 해시가 바뀌면, 이전 해시의 변환 결과를 재사용하지 않는다', async () => {
    const first = await repository.getRelease(RELEASE_ID)
    const revised = { ...workbookRelease, title: '변경한 기준정보 이름' }
    const hash = await contentHash(revised, new Sha256Hasher())
    await database.client.query(
      'update reference_releases set content = $1::jsonb, content_hash = $2 where id = $3',
      [JSON.stringify(revised), hash, RELEASE_ID],
    )

    const second = await repository.getRelease(RELEASE_ID)

    expect(second).not.toBe(first)
    expect(second.title).toBe('변경한 기준정보 이름')
  })

  it('서버 구성 루트는 DB가 있으면 DB 저장소를 선택하고, 없으면 선택하지 않는다', async () => {
    const configured = createServerContainer(
      { DATABASE_URL: 'postgresql://postgres@localhost:5433/postgres?sslmode=disable' },
      { database: database.db, log: () => {} },
    )
    const unconfigured = createServerContainer({}, { log: () => {} })

    expect(await configured.catalog?.referenceData.getRelease(RELEASE_ID)).toEqual(
      await jsonRepository.getRelease(RELEASE_ID),
    )
    expect(await configured.catalog?.modelCatalogs.getCatalog(RELEASE_ID)).toMatchObject({
      releaseId: RELEASE_ID,
    })
    expect(unconfigured.catalog).toBeNull()
  })
})
