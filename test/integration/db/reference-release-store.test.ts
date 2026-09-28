import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LoadReferenceRelease } from '@/application/platform/catalog/load-reference-release'
import { DrizzleReferenceReleaseStore } from '@/infrastructure/db/repositories/reference-release-store'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { BundledReferenceReleaseParser } from '@/infrastructure/parsers/reference-release-parser'
import workbookCatalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { createTestDatabase, type TestDatabase } from '../../support/db'
import { seedPlatformIdentity, ORG_ID } from '../../support/platform-db'
import { contentHash } from '@/application/platform/catalog/content-hash'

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

  it('새 번들을 적재해도 초기 공개 포인터와 기존 기본 표시를 유지한다', async () => {
    await loader.execute(bundle())

    const result = await loader.execute(bundle('2026-07-workbook'))

    expect(result).toMatchObject({ ok: true, value: { status: 'added' } })
    const rows = await database.client.query<{ id: string; is_default: boolean }>(
      'select id, is_default from reference_releases order by id',
    )
    expect(rows.rows).toEqual([
      { id: '2026-06-workbook', is_default: true },
      { id: '2026-07-workbook', is_default: false },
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

  it('신규 발행 형식은 배포 bootstrap으로 적재하지 않고 승인 경로를 요구한다', async () => {
    const result = await loader.execute({
      ...bundle(),
      releaseDocument: {
        ...workbookRelease,
        schemaVersion: 3,
        publication: {
          scope: { kind: 'public' },
          basePublicReleaseId: null,
          contractPolicy: null,
          referenceRevisionIds: ['00000000-0000-4000-8000-000000000913'],
        },
      },
    })
    expect(result).toMatchObject({ ok: false, error: { code: 'REFERENCE_DATA_INVALID' } })
    expect((await database.client.query('select id from reference_releases')).rows).toEqual([])
  })

  it('두 번들의 초기 적재가 겹쳐도 포인터의 generation은 1이고 초기 추가는 1번이다', async () => {
    const results = await Promise.all([
      loader.execute(bundle('seed-a')),
      loader.execute(bundle('seed-b')),
    ])
    expect(results.map((result) => result.ok && result.value.initialPointerCreated).sort()).toEqual(
      [false, true],
    )
    const heads = (
      await database.client.query<{ generation: number }>(
        'select generation from catalog_release_heads',
      )
    ).rows
    expect(heads).toEqual([{ generation: 1 }])
    expect(
      (await database.client.query('select id from reference_releases where is_default')).rows,
    ).toHaveLength(1)
  })

  it('같은 원문 해시라도 조직 자료를 공개 번들과 같은 자료로 처리하지 않는다', async () => {
    await loader.execute(bundle())
    await seedPlatformIdentity(database)
    const value = bundle('scope-reserved')
    const releaseHash = await contentHash(value.releaseDocument, new Sha256Hasher())
    const catalogHash = await contentHash(value.catalogDocument, new Sha256Hasher())
    await database.client.transaction(async (tx) => {
      await tx.query(
        `insert into reference_releases
        (id,scope,organization_id,title,currency,price_as_of,verification,content,content_hash,loaded_by_source)
        values ($1,'organization',$2,'조직 자료','USD','2026-06','unverified',$3::jsonb,$4,'bundle')`,
        ['scope-reserved', ORG_ID, value.releaseDocument, releaseHash],
      )
      await tx.query(
        'insert into model_catalogs (release_id,content,content_hash) values ($1,$2::jsonb,$3)',
        ['scope-reserved', value.catalogDocument, catalogHash],
      )
    })
    expect(await loader.execute(value)).toMatchObject({
      ok: false,
      error: { code: 'REFERENCE_DATA_CONFLICT' },
    })
    expect(
      (await database.client.query('select current_release_id from catalog_release_heads')).rows,
    ).toEqual([{ current_release_id: workbookRelease.releaseId }])
  })
})
