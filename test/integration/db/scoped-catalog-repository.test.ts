import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { DbReferenceDataRepository } from '@/infrastructure/db/repositories/db-reference-data-repository'
import { DbModelCatalogRepository } from '@/infrastructure/db/repositories/db-model-catalog-repository'
import { DbCatalogPublicationRepository } from '@/infrastructure/db/repositories/db-catalog-publication-repository'
import { parseReferenceRelease } from '@/infrastructure/reference-data/json-reference-data-repository'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import release from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import catalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import { createProjectHttpFixture } from '../../support/project-http'
import { ORG_ID, SECOND_ORG_ID, SECOND_USER_ID, USER_ID } from '../../support/platform-db'

describe('공개·조직에 바인딩한 기준정보 저장소', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
    for (const [id, organizationId] of [
      ['org-a-release', ORG_ID],
      ['org-b-release', SECOND_ORG_ID],
    ]) {
      const document = { ...release, releaseId: id, title: id }
      const models = { ...catalog, releaseId: id, sourceNote: id }
      const hasher = new Sha256Hasher()
      await f.database.client.transaction(async (tx) => {
        await tx.query(
          `insert into reference_releases
          (id,scope,organization_id,title,currency,price_as_of,verification,content,content_hash,loaded_by_source)
          values ($1,'organization',$2,$1,'USD','2026-06','unverified',$3::jsonb,$4,'bundle')`,
          [id, organizationId, document, await hasher.sha256Hex(canonicalJson(document))],
        )
        await tx.query(
          'insert into model_catalogs (release_id,content,content_hash) values ($1,$2::jsonb,$3)',
          [id, models, await hasher.sha256Hex(canonicalJson(models))],
        )
        await tx.query(
          'insert into catalog_release_heads (scope_key,organization_id,current_release_id,generation) values ($1,$2,$3,1)',
          ['org:' + organizationId, organizationId, id],
        )
      })
    }
  })
  afterEach(async () => f?.database.close())

  it('공개 저장소는 조직 원문과 모델 목록을 읽거나 목록에 포함하지 않는다', async () => {
    const references = new DbReferenceDataRepository(f.database.db)
    const models = new DbModelCatalogRepository(f.database.db)
    expect((await references.listReleases()).map((item) => item.releaseId)).toEqual([
      release.releaseId,
    ])
    await expect(references.getRelease('org-a-release')).rejects.toMatchObject({
      code: 'RELEASE_NOT_FOUND',
    })
    await expect(models.getCatalog('org-a-release')).rejects.toMatchObject({
      code: 'RELEASE_NOT_FOUND',
    })
  })

  it('두 조직의 구성원이어도 요청에 바인딩한 조직만 읽으며 기본값은 조직 포인터다', async () => {
    const context = { kind: 'organization' as const, organizationId: ORG_ID, actorUserId: USER_ID }
    const references = new DbReferenceDataRepository(f.database.db, parseReferenceRelease, context)
    const models = new DbModelCatalogRepository(f.database.db, context)
    expect((await references.getRelease('org-a-release')).title).toBe('org-a-release')
    expect((await models.getCatalog('org-a-release')).sourceNote).toBe('org-a-release')
    expect(await references.getDefaultReleaseId()).toBe('org-a-release')
    expect((await references.listReleases()).map((item) => item.releaseId)).toEqual([
      'org-a-release',
    ])
    await expect(references.getRelease('org-b-release')).rejects.toMatchObject({
      code: 'RELEASE_NOT_FOUND',
    })
    await expect(models.getCatalog('org-b-release')).rejects.toMatchObject({
      code: 'RELEASE_NOT_FOUND',
    })
  })

  it('캐시에 같은 원문이 있어도 현재 자격을 회수하면 다시 반환하지 않는다', async () => {
    const context = {
      kind: 'organization' as const,
      organizationId: ORG_ID,
      actorUserId: SECOND_USER_ID,
    }
    const references = new DbReferenceDataRepository(f.database.db, parseReferenceRelease, context)
    const models = new DbModelCatalogRepository(f.database.db, context)
    await references.getRelease('org-a-release')
    await models.getCatalog('org-a-release')
    const publications = new DbCatalogPublicationRepository(f.database.db, context)
    await publications.readData('org-a-release')
    await f.database.client.query(
      "update memberships set status='removed',removed_at=now() where organization_id=$1 and user_id=$2",
      [ORG_ID, SECOND_USER_ID],
    )
    await expect(references.getRelease('org-a-release')).rejects.toMatchObject({
      code: 'RELEASE_NOT_FOUND',
    })
    await expect(models.getCatalog('org-a-release')).rejects.toMatchObject({
      code: 'RELEASE_NOT_FOUND',
    })
    await expect(publications.readData('org-a-release')).rejects.toMatchObject({
      code: 'RELEASE_NOT_FOUND',
    })
    await expect(publications.list({ limit: 50, includeWithdrawn: false })).rejects.toMatchObject({
      code: 'RELEASE_NOT_FOUND',
    })
  })

  it('발행 목록은 현재 포인터·검증 상태와 범위별 항목을 반환한다', async () => {
    const publicRepository = new DbCatalogPublicationRepository(f.database.db)
    const publicPage = await publicRepository.list({ limit: 50, includeWithdrawn: false })
    expect(publicPage.currentReleaseId).toBe(release.releaseId)
    expect(publicPage.items).toHaveLength(1)
    expect(publicPage.items[0]).toMatchObject({
      releaseId: release.releaseId,
      scope: { kind: 'public' },
      isCurrent: true,
      verification: 'unverified',
      withdrawal: null,
    })
    const organizationRepository = new DbCatalogPublicationRepository(f.database.db, {
      kind: 'organization',
      organizationId: ORG_ID,
      actorUserId: USER_ID,
    })
    expect(
      (await organizationRepository.list({ limit: 50, includeWithdrawn: false })).items,
    ).toMatchObject([
      { releaseId: 'org-a-release', scope: { kind: 'organization', organizationId: ORG_ID } },
    ])
    await expect(organizationRepository.readData('org-b-release')).rejects.toMatchObject({
      code: 'RELEASE_NOT_FOUND',
    })
  })

  it('철회 후에도 과거 불변 원문·정확한 항목과 해시를 읽으며 목록 상태만 달라진다', async () => {
    const repository = new DbCatalogPublicationRepository(f.database.db)
    const before = await repository.readData(release.releaseId)
    const document = { ...release, releaseId: 'replacement-release' }
    const models = { ...catalog, releaseId: document.releaseId }
    const hasher = new Sha256Hasher()
    await f.database.client.transaction(async (tx) => {
      await tx.query(
        `insert into reference_releases
        (id,scope,title,currency,price_as_of,verification,content,content_hash,loaded_by_source)
        values ($1,'public','대체 버전','USD','2026-06','unverified',$2::jsonb,$3,'bundle')`,
        [document.releaseId, document, await hasher.sha256Hex(canonicalJson(document))],
      )
      await tx.query(
        'insert into model_catalogs (release_id,content,content_hash) values ($1,$2::jsonb,$3)',
        [document.releaseId, models, await hasher.sha256Hex(canonicalJson(models))],
      )
      await tx.query(
        "update catalog_release_heads set current_release_id=$1,generation=generation+1 where scope_key='public'",
        [document.releaseId],
      )
      await tx.query(
        `insert into catalog_release_withdrawals
        (id,release_id,scope_key,replacement_release_id,reason,withdrawn_by,request_id)
        values ('00000000-0000-4000-8000-000000000904',$1,'public',$2,'정정',$3,'withdrawal-test')`,
        [release.releaseId, document.releaseId, USER_ID],
      )
    })
    expect(await repository.readData(release.releaseId)).toEqual(before)
    const active = await repository.list({ limit: 1, includeWithdrawn: false })
    expect(active.items.map((item) => item.releaseId)).toEqual([document.releaseId])
    const all = await repository.list({ limit: 1, includeWithdrawn: true })
    expect(all.nextCursor).toBeTypeOf('string')
    const page = await repository.list({
      limit: 1,
      includeWithdrawn: true,
      cursor: all.nextCursor!,
    })
    expect(page.items).toMatchObject([
      {
        releaseId: release.releaseId,
        isCurrent: false,
        withdrawal: { reason: '정정', replacementReleaseId: document.releaseId },
      },
    ])
    expect(before.releaseDocument).toEqual(release)
    expect(before.manifest).toMatchObject({ referenceRevisionIds: [expect.any(String)] })
    expect(Object.isFrozen(before.releaseDocument)).toBe(true)
  })
})
