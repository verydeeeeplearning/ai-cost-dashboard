import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { DbCatalogPublicationRepository } from '@/infrastructure/db/repositories/db-catalog-publication-repository'
import { DbReferenceDataRepository } from '@/infrastructure/db/repositories/db-reference-data-repository'
import { DbModelCatalogRepository } from '@/infrastructure/db/repositories/db-model-catalog-repository'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import release from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import catalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import { createProjectHttpFixture } from '../../support/project-http'
import { USER_ID } from '../../support/platform-db'
import { priceRevisionInput } from '../../support/price-revision'
import { linkEvidence, seedApprovedRevision, seedEvidence } from '../../support/publication-db'

describe('신규 발행 원문과 실제 연결 항목의 대조', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
  })
  afterEach(async () => f?.database.close())

  async function seed(
    id: string,
    variant:
      | 'ids'
      | 'kind'
      | 'price'
      | 'observation'
      | 'fx'
      | 'model-space'
      | 'model-raw-difference'
      | null = null,
    publication: { readonly linkEvidence?: boolean; readonly approvalId?: string } = {},
  ) {
    const item = (
      await f.database.client.query<{
        revision_id: string
        logical_key: string
        content_hash: string
      }>(
        'select i.revision_id,i.logical_key,v.content_hash from catalog_release_items i join reference_revisions v on v.id=i.revision_id where i.release_id=$1',
        [release.releaseId],
      )
    ).rows[0]!
    const option = release.deploymentOptions.find((item) => item.kind === 'api')!
    const hasher = new Sha256Hasher()
    const hash = (value: unknown) => hasher.sha256Hex(canonicalJson(value))
    const fxId = randomUUID()
    const modelRevisionId = randomUUID()
    const modelVariant = variant === 'model-space' || variant === 'model-raw-difference'
    const { evidenceId } = await seedEvidence(f.database.client)
    const approved = await seedApprovedRevision(f.database.client)
    const fxPayload = { from: 'USD', to: 'KRW', rate: '1500', asOf: '2026-09-28', provider: 'ECB' }
    const price = priceRevisionInput({
      id: variant === 'kind' ? item.revision_id : randomUUID(),
      logicalKey: 'api-test:input',
      optionId: option.id,
      modelId: 'model-test',
      provider: 'provider-test',
      unitQuantity: '1000000',
      rate: variant === 'fx' ? '3000' : '2',
      currency: variant === 'fx' ? 'KRW' : 'USD',
      conversionFxRevisionId: variant === 'fx' ? fxId : null,
      evidenceIds: [evidenceId],
      ...(variant === 'observation'
        ? { effectiveFrom: null, effectiveDateStatus: 'unknown' as const }
        : {}),
    })
    const payload = Object.fromEntries(
      Object.entries(price).filter(([key]) => key !== 'id' && key !== 'contentHash'),
    )
    const storedPrice = { ...price, contentHash: await hash(payload) }
    const priced = variant === 'price' || variant === 'fx' || variant === 'observation'
    const actualIds = priced ? [price.id, ...(variant === 'fx' ? [fxId] : [])] : [item.revision_id]
    if (modelVariant) actualIds.push(modelRevisionId)
    const document = {
      ...release,
      schemaVersion: 3,
      releaseId: id,
      publication: {
        scope: { kind: 'public' },
        basePublicReleaseId: null,
        contractPolicy: null,
        referenceRevisionIds: variant === 'ids' ? [randomUUID()] : actualIds,
      },
      deploymentOptions: release.deploymentOptions.map((original) =>
        variant === 'observation' || (variant !== 'kind' && !priced) || original.id !== option.id
          ? original
          : {
              ...original,
              model: 'Model test',
              priceSelection: {
                query: {
                  scope: { kind: 'public' },
                  modelId: 'model-test',
                  optionId: option.id,
                  provider: 'provider-test',
                  channel: 'native_api',
                  region: null,
                  valuationDate: '2026-09-28',
                  ...(variant === 'fx'
                    ? { conversionRates: [{ revisionId: fxId, currency: 'KRW', perUsd: '2000' }] }
                    : {}),
                },
                revisions: [
                  ...(priced
                    ? [storedPrice]
                    : [
                        priceRevisionInput({
                          id: item.revision_id,
                          logicalKey: item.logical_key,
                          contentHash: item.content_hash,
                          optionId: option.id,
                          modelId: 'model-test',
                          provider: 'provider-test',
                        }),
                      ]),
                ],
              },
            },
      ),
    }
    const models = {
      ...catalog,
      releaseId: id,
      models: [
        ...catalog.models,
        {
          id: 'model-test',
          name: variant === 'model-space' ? 'Model test ' : 'Model test',
          company: 'provider-test',
          weights: 'closed',
          qualityTier: 'basic',
          sourceRef: '검증 근거',
        },
      ],
    }
    const manifest = {
      schemaVersion: modelVariant ? 2 : 1,
      ...(modelVariant ? { modelRevisionIds: [modelRevisionId], modelAliasIds: [] } : {}),
      releaseHash: await hash(document),
      catalogHash: await hash(models),
      referenceRevisionIds: actualIds,
      basePublicReleaseId: null,
      contractPolicy: null,
      source: 'publication',
    }
    await f.database.client.transaction(async (tx) => {
      if (modelVariant) {
        const modelPayload = { ...models.models.at(-1)!, name: 'Model test ' }
        await tx.query(
          `insert into reference_revisions
          (id,scope,scope_key,kind,logical_key,payload_version,payload,content_hash,evidence_ids,created_by)
          values ($1,'public','public','model','model:model-test',1,$2::jsonb,$3,$4::uuid[],$5)`,
          [modelRevisionId, modelPayload, await hash(modelPayload), [evidenceId], USER_ID],
        )
        await linkEvidence(tx, modelRevisionId, [evidenceId])
      }
      if (priced) {
        await tx.query(
          `insert into reference_revisions
          (id,scope,scope_key,kind,logical_key,payload_version,payload,content_hash,evidence_ids,created_by)
          values ($1,'public','public','price',$2,1,$3::jsonb,$4,$5::uuid[],$6)`,
          [
            price.id,
            price.logicalKey,
            payload,
            storedPrice.contentHash,
            price.evidenceIds,
            USER_ID,
          ],
        )
        if (publication.linkEvidence !== false) await linkEvidence(tx, price.id, price.evidenceIds)
        if (variant === 'fx')
          await tx.query(
            `insert into reference_revisions
          (id,scope,scope_key,kind,logical_key,payload_version,payload,content_hash,created_by)
          values ($1,'public','public','fx','fx:USD:KRW',1,$2::jsonb,$3,$4)`,
            [fxId, fxPayload, await hash(fxPayload), USER_ID],
          )
      }
      await tx.query(
        `insert into reference_releases
        (id,scope,title,currency,price_as_of,verification,content,content_hash,loaded_by_source)
        values ($1,'public',$1,'USD','2026-09','unverified',$2::jsonb,$3,'publication')`,
        [id, document, manifest.releaseHash],
      )
      await tx.query(
        'insert into model_catalogs (release_id,content,content_hash) values ($1,$2::jsonb,$3)',
        [id, models, manifest.catalogHash],
      )
      await tx.query(
        `insert into catalog_release_manifests
        (release_id,scope_key,source,change_set_revision_id,approval_id,manifest,content_hash,published_by)
        values ($1,'public','publication',$2,$3,$4::jsonb,$5,$6)`,
        [
          id,
          approved.revisionId,
          publication.approvalId ?? approved.approvalId,
          manifest,
          await hash(manifest),
          USER_ID,
        ],
      )
      await tx.query(
        "insert into catalog_release_items (release_id,revision_id,logical_key,scope_key) values ($1,$2,$3,'public')",
        [id, priced ? price.id : item.revision_id, priced ? price.logicalKey : item.logical_key],
      )
      if (variant === 'fx')
        await tx.query(
          "insert into catalog_release_items (release_id,revision_id,logical_key,scope_key) values ($1,$2,'fx:USD:KRW','public')",
          [id, fxId],
        )
      if (modelVariant)
        await tx.query(
          "insert into catalog_release_items (release_id,revision_id,logical_key,scope_key) values ($1,$2,'model:model-test','public')",
          [id, modelRevisionId],
        )
    })
    return { document, models, manifest }
  }

  it('같은 원문 모델 이름의 끝 공백은 무결성을 유지하고 화면 모델만 정규화한다', async () => {
    const id = 'model-space-release'
    const seeded = await seed(id, 'model-space')
    const data = await new DbCatalogPublicationRepository(f.database.db).readData(id)
    expect(data.modelCatalogDocument).toEqual(seeded.models)
    const parsed = await new DbModelCatalogRepository(f.database.db).getCatalog(id)
    expect(parsed.models.find((model) => model.id === 'model-test')?.name).toBe('Model test')
  })

  it('계산 대안에 쓰지 않은 가격 개정도 고정 근거와 읽고 적용일을 추정하지 않는다', async () => {
    const seeded = await seed('observed-price-release', 'observation')
    const data = await new DbCatalogPublicationRepository(f.database.db).readPriceObservations(
      'observed-price-release',
    )
    expect(data.observations).toHaveLength(1)
    expect(data.observations[0]?.price).toMatchObject({
      modelId: 'model-test',
      rate: '2',
      effectiveFrom: null,
      effectiveDateStatus: 'unknown',
    })
    expect(data.observations[0]?.evidence).toEqual([
      expect.objectContaining({
        id: expect.any(String),
        sourceUrl: expect.any(String),
        observedAt: expect.stringMatching(/^\d{4}-/),
        rawHash: expect.stringMatching(/^[a-f0-9]{64}$/),
      }),
    ])
    expect(seeded.manifest.referenceRevisionIds).toContain(data.observations[0]?.price.id)
    const parsed = await new DbModelCatalogRepository(f.database.db).getCatalog(
      'observed-price-release',
    )
    expect(parsed.priceObservations).toEqual(data.observations)
    expect(seeded.document.deploymentOptions.some((option) => 'priceSelection' in option)).toBe(
      false,
    )
    await expect(
      new DbCatalogPublicationRepository(f.database.db).readPriceObservations('missing'),
    ).rejects.toMatchObject({ code: 'RELEASE_NOT_FOUND' })
  })

  it('정규화한 이름이 같아도 모델 목록과 고정 모델 개정의 원문이 다르면 거부한다', async () => {
    await seed('model-different-raw', 'model-raw-difference')
    await expect(
      new DbCatalogPublicationRepository(f.database.db).readData('model-different-raw'),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })

  it('정상 발행은 가격 항목의 근거 연결과 같은 개정의 승인이 있어야 하고, 없으면 원문도 저장하지 않는다', async () => {
    // Arrange
    const other = await seedApprovedRevision(f.database.client)

    // Act and Assert
    await expect(seed('no-evidence-link', 'price', { linkEvidence: false })).rejects.toMatchObject({
      code: '23514',
    })
    await expect(
      seed('other-approval', 'price', { approvalId: other.approvalId }),
    ).rejects.toMatchObject({ code: '23514' })
    const stored = await f.database.client.query(
      "select id from reference_releases where id in ('no-evidence-link','other-approval')",
    )
    expect(stored.rows).toHaveLength(0)
  })

  it('발행 항목을 상속한 형식 3의 원문·모델 목록·manifest를 그대로 읽는다', async () => {
    const pair = await seed('modern-release')
    const reader = new DbCatalogPublicationRepository(f.database.db)
    const data = await reader.readData('modern-release')
    expect(data).toMatchObject({
      releaseDocument: pair.document,
      modelCatalogDocument: pair.models,
      manifest: pair.manifest,
    })
    expect(
      (await new DbReferenceDataRepository(f.database.db).getRelease('modern-release')).publication
        ?.referenceRevisionIds,
    ).toEqual(pair.document.publication.referenceRevisionIds)
  })

  it.each(['ids', 'kind'] as const)(
    '새 원문의 %s 참조가 실제 항목과 다르면 계산·목록 조회도 거부한다',
    async (invalid) => {
      await seed('invalid-' + invalid, invalid)
      const id = 'invalid-' + invalid
      await expect(
        new DbCatalogPublicationRepository(f.database.db).readData(id),
      ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
      await expect(
        new DbReferenceDataRepository(f.database.db).getRelease(id),
      ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
      await expect(
        new DbModelCatalogRepository(f.database.db).getCatalog(id),
      ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    },
  )
  it('정규 가격 원문과 실제 가격 개정의 해시·값을 함께 검증한다', async () => {
    const pair = await seed('priced-release', 'price')
    const data = await new DbCatalogPublicationRepository(f.database.db).readData('priced-release')
    expect(data.releaseDocument).toEqual(pair.document)
    expect(
      (
        await new DbReferenceDataRepository(f.database.db).getRelease('priced-release')
      ).options.find((option) => option.kind === 'api'),
    ).toMatchObject({ priceSelection: { revisions: [{ rate: '2', unitQuantity: '1000000' }] } })
  })
  it('고정 환율의 ID가 같아도 발행된 원문과 값이 다르면 계산을 거부한다', async () => {
    await seed('invalid-fx', 'fx')
    await expect(
      new DbReferenceDataRepository(f.database.db).getRelease('invalid-fx'),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
})
