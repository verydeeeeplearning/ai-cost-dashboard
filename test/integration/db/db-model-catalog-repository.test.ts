import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { valueOrThrow } from '@/application/errors'
import { contentHash } from '@/application/platform/catalog/content-hash'
import { LoadReferenceRelease } from '@/application/platform/catalog/load-reference-release'
import { DbModelCatalogRepository } from '@/infrastructure/db/repositories/db-model-catalog-repository'
import { DrizzleReferenceReleaseStore } from '@/infrastructure/db/repositories/reference-release-store'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { BundledReferenceReleaseParser } from '@/infrastructure/parsers/reference-release-parser'
import { JsonModelCatalogRepository } from '@/infrastructure/reference-data/json-model-catalog-repository'
import workbookCatalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { createTestDatabase, type TestDatabase } from '../../support/db'

const RELEASE_ID = workbookRelease.releaseId

describe('DB 모델 목록 저장소', () => {
  let database: TestDatabase
  let repository: DbModelCatalogRepository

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
    repository = new DbModelCatalogRepository(database.db)
  })

  afterEach(async () => {
    await database.close()
  })

  it('DB 모델 목록은 JSON 모델 목록과 깊은 비교로 같다', async () => {
    const jsonRepository = new JsonModelCatalogRepository({
      [RELEASE_ID]: async () => workbookCatalog,
    })

    expect(await repository.getCatalog(RELEASE_ID)).toEqual(
      await jsonRepository.getCatalog(RELEASE_ID),
    )
  })

  it('같은 내용 해시의 두 번째 모델 목록 조회는 변환한 객체를 재사용한다', async () => {
    const first = await repository.getCatalog(RELEASE_ID)
    const second = await repository.getCatalog(RELEASE_ID)

    expect(second).toBe(first)
  })

  it('DB 내용 해시가 바뀌면, 이전 모델 목록을 재사용하지 않는다', async () => {
    const first = await repository.getCatalog(RELEASE_ID)
    const revised = { ...workbookCatalog, sourceNote: '변경한 모델 목록 설명' }
    const hash = await contentHash(revised, new Sha256Hasher())
    await database.client.query(
      'update model_catalogs set content = $1::jsonb, content_hash = $2 where release_id = $3',
      [JSON.stringify(revised), hash, RELEASE_ID],
    )

    const second = await repository.getCatalog(RELEASE_ID)

    expect(second).not.toBe(first)
    expect(second.sourceNote).toBe('변경한 모델 목록 설명')
  })
})
