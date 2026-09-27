import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../../support/db'

const CONTENT_HASH = 'a'.repeat(64)
const ORGANIZATION_ID = '00000000-0000-4000-8000-000000000001'

interface ReleaseRow {
  readonly id: string
  readonly scope?: 'public' | 'organization'
  readonly organizationId?: string | null
  readonly isDefault?: boolean
  readonly contentHash?: string
}

async function insertRelease(database: TestDatabase, row: ReleaseRow): Promise<void> {
  await database.client.query(
    `insert into reference_releases
       (id, scope, organization_id, title, currency, price_as_of, verification, status,
        is_default, content, content_hash, loaded_by_source)
     values ($1, $2, $3, '테스트 릴리스', 'USD', '2026-06', 'unverified', 'published',
             $4, '{"schemaVersion":2}'::jsonb, $5, 'bundle')`,
    [
      row.id,
      row.scope ?? 'public',
      row.organizationId ?? null,
      row.isDefault ?? false,
      row.contentHash ?? CONTENT_HASH,
    ],
  )
}

describe('기준정보 스키마(마이그레이션 0001)', () => {
  let database: TestDatabase

  beforeEach(async () => {
    database = await createTestDatabase()
  })

  afterEach(async () => {
    await database.close()
  })

  it('기본 릴리스 표시는 1개 행에만 허용한다', async () => {
    await insertRelease(database, { id: 'release-1', isDefault: true })

    await expect(
      insertRelease(database, { id: 'release-2', isDefault: true }),
    ).rejects.toMatchObject({ code: '23505' })
    await insertRelease(database, { id: 'release-3' })
  })

  it('scope가 organization이면 organization_id가 필요하고, public이면 organization_id가 없어야 한다', async () => {
    await insertRelease(database, { id: 'public-release' })
    await insertRelease(database, {
      id: 'organization-release',
      scope: 'organization',
      organizationId: ORGANIZATION_ID,
    })

    await expect(
      insertRelease(database, { id: 'organization-without-id', scope: 'organization' }),
    ).rejects.toMatchObject({ code: '23514' })
    await expect(
      insertRelease(database, { id: 'public-with-id', organizationId: ORGANIZATION_ID }),
    ).rejects.toMatchObject({ code: '23514' })
  })

  it('내용 해시는 16진수 64자 형식만 허용한다', async () => {
    await insertRelease(database, { id: 'valid-release' })

    await expect(
      insertRelease(database, { id: 'short-hash', contentHash: 'a'.repeat(63) }),
    ).rejects.toMatchObject({ code: '23514' })
    await expect(
      insertRelease(database, { id: 'upper-hash', contentHash: 'A'.repeat(64) }),
    ).rejects.toMatchObject({ code: '23514' })
    await expect(
      database.client.query(
        `insert into model_catalogs (release_id, content, content_hash)
         values ($1, '{"schemaVersion":1}'::jsonb, $2)`,
        ['valid-release', 'g'.repeat(64)],
      ),
    ).rejects.toMatchObject({ code: '23514' })
  })

  it('모델 목록은 존재하는 릴리스만 참조한다', async () => {
    await insertRelease(database, { id: 'valid-release' })

    await expect(
      database.client.query(
        `insert into model_catalogs (release_id, content, content_hash)
         values ($1, '{"schemaVersion":1}'::jsonb, $2)`,
        ['missing-release', CONTENT_HASH],
      ),
    ).rejects.toMatchObject({ code: '23503' })
    await database.client.query(
      `insert into model_catalogs (release_id, content, content_hash)
       values ($1, '{"schemaVersion":1}'::jsonb, $2)`,
      ['valid-release', CONTENT_HASH],
    )
  })
})
