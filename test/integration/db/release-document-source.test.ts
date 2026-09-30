import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { valueOrThrow } from '@/application/errors'
import { LoadReferenceRelease } from '@/application/platform/catalog/load-reference-release'
import { DbReleaseDocumentSource } from '@/infrastructure/db/repositories/release-document-source'
import { DrizzleReferenceReleaseStore } from '@/infrastructure/db/repositories/reference-release-store'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { BundledReferenceReleaseParser } from '@/infrastructure/parsers/reference-release-parser'
import catalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import release from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { createTestDatabase, type TestDatabase } from '../../support/db'

describe('DB 릴리스 원문 읽기', () => {
  let database: TestDatabase

  beforeEach(async () => {
    database = await createTestDatabase()
    valueOrThrow(
      await new LoadReferenceRelease({
        store: new DrizzleReferenceReleaseStore(database.db),
        parser: new BundledReferenceReleaseParser(),
        hasher: new Sha256Hasher(),
      }).execute({ releaseDocument: release, catalogDocument: catalog, isDefault: true }),
    )
  })
  afterEach(async () => database.close())

  it('적재한 릴리스와 모델 목록 원문을 그대로 반환하고, 없는 릴리스는 null이다', async () => {
    // Arrange
    const source = new DbReleaseDocumentSource(database.db)

    // Act
    const found = await source.read(release.releaseId)
    const missing = await source.read('missing-release')

    // Assert
    expect(found).toEqual({ releaseDocument: release, modelCatalogDocument: catalog })
    expect(missing).toBeNull()
  })
})
