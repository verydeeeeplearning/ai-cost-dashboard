import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LoadReferenceRelease } from '@/application/platform/catalog/load-reference-release'
import { DrizzleReferenceReleaseStore } from '@/infrastructure/db/repositories/reference-release-store'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { BundledReferenceReleaseParser } from '@/infrastructure/parsers/reference-release-parser'
import workbookCatalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { createTestDatabase, type TestDatabase } from '../../support/db'

describe('기준정보 릴리스 DB 적재', () => {
  let database: TestDatabase
  let loader: LoadReferenceRelease

  beforeEach(async () => {
    database = await createTestDatabase()
    loader = new LoadReferenceRelease({
      store: new DrizzleReferenceReleaseStore(database.db),
      parser: new BundledReferenceReleaseParser(),
      hasher: new Sha256Hasher(),
    })
  })

  afterEach(async () => {
    await database.close()
  })

  function bundle(releaseId = workbookRelease.releaseId) {
    return {
      releaseDocument: { ...workbookRelease, releaseId },
      catalogDocument: { ...workbookCatalog, releaseId },
      isDefault: true,
    }
  }

  it('검증한 릴리스와 모델 목록 원문을 같은 트랜잭션에 추가한다', async () => {
    const result = await loader.execute(bundle())

    expect(result).toMatchObject({ ok: true, value: { status: 'added' } })
    const releases = await database.client.query<{
      id: string
      scope: string
      is_default: boolean
      content: unknown
      content_hash: string
      loaded_by_source: string
    }>(
      'select id, scope, is_default, content, content_hash, loaded_by_source from reference_releases',
    )
    const catalogs = await database.client.query<{
      release_id: string
      content: unknown
      content_hash: string
    }>('select release_id, content, content_hash from model_catalogs')
    expect(releases.rows).toMatchObject([
      {
        id: workbookRelease.releaseId,
        scope: 'public',
        is_default: true,
        content: workbookRelease,
        content_hash: '160fe2268ada95add0d961b9fcf052e9c2567d617e1a8b9ccc684dc7fcea32cc',
        loaded_by_source: 'bundle',
      },
    ])
    expect(catalogs.rows).toEqual([
      {
        release_id: workbookRelease.releaseId,
        content: workbookCatalog,
        content_hash: '1e89851ec44e7c4095982aa7f68718e4b2589590245f7d97c9575d5214ab750d',
      },
    ])
  })

  it('같은 원문을 다시 적재하면, 적재 시각과 내용을 바꾸지 않는다', async () => {
    await loader.execute(bundle())
    const before = await database.client.query<{ loaded_at: Date; content_hash: string }>(
      'select loaded_at, content_hash from reference_releases',
    )

    const result = await loader.execute(bundle())

    expect(result).toMatchObject({ ok: true, value: { status: 'unchanged' } })
    const after = await database.client.query<{ loaded_at: Date; content_hash: string }>(
      'select loaded_at, content_hash from reference_releases',
    )
    expect(after.rows).toEqual(before.rows)
  })

  it('같은 릴리스 ID의 릴리스나 모델 목록 내용이 다르면, 기존 행을 유지한다', async () => {
    await loader.execute(bundle())
    const changedRelease = {
      ...bundle(),
      releaseDocument: { ...workbookRelease, title: '변경한 릴리스 이름' },
    }
    const changedCatalog = {
      ...bundle(),
      catalogDocument: { ...workbookCatalog, sourceNote: '변경한 모델 목록 설명' },
    }

    const releaseResult = await loader.execute(changedRelease)
    const catalogResult = await loader.execute(changedCatalog)

    expect(releaseResult).toMatchObject({ ok: false, error: { code: 'REFERENCE_DATA_CONFLICT' } })
    expect(catalogResult).toMatchObject({ ok: false, error: { code: 'REFERENCE_DATA_CONFLICT' } })
    const release = await database.client.query<{ content: unknown }>(
      'select content from reference_releases',
    )
    const catalog = await database.client.query<{ content: unknown }>(
      'select content from model_catalogs',
    )
    expect(release.rows[0]?.content).toEqual(workbookRelease)
    expect(catalog.rows[0]?.content).toEqual(workbookCatalog)
  })

  it('새 기본 릴리스를 적재하면, 기존 기본 표시를 해제한다', async () => {
    await loader.execute(bundle())

    const result = await loader.execute(bundle('2026-07-workbook'))

    expect(result).toMatchObject({ ok: true, value: { status: 'added' } })
    const rows = await database.client.query<{ id: string; is_default: boolean }>(
      'select id, is_default from reference_releases order by id',
    )
    expect(rows.rows).toEqual([
      { id: '2026-06-workbook', is_default: false },
      { id: '2026-07-workbook', is_default: true },
    ])
  })

  it('2A 릴리스 또는 모델 목록 검증에 실패하면, DB에 아무 행도 추가하지 않는다', async () => {
    const invalidRelease = {
      ...bundle(),
      releaseDocument: { ...workbookRelease, currency: 'usd' },
    }
    const invalidCatalog = {
      ...bundle(),
      catalogDocument: { ...workbookCatalog, releaseId: '다른-릴리스' },
    }

    const releaseResult = await loader.execute(invalidRelease)
    const catalogResult = await loader.execute(invalidCatalog)

    expect(releaseResult).toMatchObject({ ok: false, error: { code: 'REFERENCE_DATA_INVALID' } })
    expect(catalogResult).toMatchObject({ ok: false, error: { code: 'REFERENCE_DATA_INVALID' } })
    const rows = await database.client.query<{ count: number }>(
      'select count(*)::int as count from reference_releases',
    )
    expect(rows.rows[0]?.count).toBe(0)
  })
})
