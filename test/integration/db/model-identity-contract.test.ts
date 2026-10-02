import { randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { ModelRegistration } from '@/domain/platform/publication/catalog-changes'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { DrizzleIngestionRepository } from '@/infrastructure/db/repositories/ingestion-repository'
import { DrizzleCatalogPublicationWriter } from '@/infrastructure/db/repositories/catalog-publication-writer'
import { DbModelCatalogRepository } from '@/infrastructure/db/repositories/db-model-catalog-repository'
import { DbCatalogPublicationRepository } from '@/infrastructure/db/repositories/db-catalog-publication-repository'
import { ListModelCatalog } from '@/application/use-cases/list-model-catalog'
import { DbReferenceDataRepository } from '@/infrastructure/db/repositories/db-reference-data-repository'
import { visibleModels } from '@/presentation/view-models/catalog-list'
import catalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import release from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { createProjectHttpFixture } from '../../support/project-http'
import { seedEvidence } from '../../support/publication-db'
import { ORG_ID, USER_ID, seedPlatformIdentity } from '../../support/platform-db'

const hash = (value: unknown) => new Sha256Hasher().sha256Hex(canonicalJson(value))
describe('고정 모델 개정·조건별 대응의 DB 계약', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  let evidence: Awaited<ReturnType<typeof seedEvidence>>
  let modelRevisionId: string
  beforeEach(async () => {
    f = await createProjectHttpFixture()
    evidence = await seedEvidence(f.database.client)
    modelRevisionId = randomUUID()
    await f.database.client.query(
      `insert into reference_revisions (id,scope,scope_key,kind,logical_key,payload_version,payload,content_hash,evidence_ids,created_by)
      values ($1,'public','public','model',$2,1,$3::jsonb,$4,$5,$6)`,
      [
        modelRevisionId,
        `model:${catalog.models[0]!.id}`,
        JSON.stringify(catalog.models[0]),
        await hash(catalog.models[0]),
        [evidence.evidenceId],
        USER_ID,
      ],
    )
  })
  afterEach(async () => f.database.close())

  async function alias(
    channel = 'native_api',
    region: string | null = null,
    origin = evidence,
    targetRevisionId = modelRevisionId,
    providerModelId = 'raw-model-preview',
  ) {
    const id = randomUUID()
    const value = {
      sourceId: origin.sourceId,
      providerModelId,
      channel,
      region,
      modelRevisionId: targetRevisionId,
      evidenceIds: [origin.evidenceId],
    }
    await f.database.client.query(
      `insert into model_aliases (id,source_id,provider_model_id,model_revision_id,channel,region,evidence_ids,content_hash,approved_by)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        id,
        value.sourceId,
        value.providerModelId,
        targetRevisionId,
        channel,
        region,
        value.evidenceIds,
        await hash(value),
        USER_ID,
      ],
    )
    return { id, ...value }
  }

  async function publish(aliasIds: string[]) {
    const releaseId = 'identity-' + randomUUID()
    const doc = { ...release, releaseId }
    const modelDoc = { ...catalog, releaseId }
    const manifest = {
      schemaVersion: 2,
      releaseHash: await hash(doc),
      catalogHash: await hash(modelDoc),
      referenceRevisionIds: [modelRevisionId],
      modelRevisionIds: [modelRevisionId],
      modelAliasIds: aliasIds,
      basePublicReleaseId: null,
      contractPolicy: null,
      source: 'bootstrap',
    }
    await f.database.client.transaction(async (tx) => {
      await tx.query(
        `insert into reference_releases (id,scope,title,currency,price_as_of,verification,status,is_default,content,content_hash,loaded_by_source)
      values ($1,'public','고정 대응 시험','USD','2026-10','unverified','published',false,$2::jsonb,$3,'bundle')`,
        [releaseId, JSON.stringify(doc), manifest.releaseHash],
      )
      await tx.query(
        `insert into catalog_release_manifests (release_id,scope_key,source,manifest,content_hash)
      values ($1,'public','bootstrap',$2::jsonb,$3)`,
        [releaseId, JSON.stringify(manifest), await hash(manifest)],
      )
      await tx.query(
        `insert into catalog_release_items (release_id,revision_id,logical_key,scope_key)
      values ($1,$2,$3,'public')`,
        [releaseId, modelRevisionId, `model:${catalog.models[0]!.id}`],
      )
      await tx.query(
        'insert into model_catalogs (release_id,content,content_hash) values ($1,$2::jsonb,$3)',
        [releaseId, JSON.stringify(modelDoc), manifest.catalogHash],
      )
    })
    return releaseId
  }

  it('동일 원문 ID와 모델 개정에 다른 채널·지역의 대응을 따로 등록한다', async () => {
    await alias()
    await alias('openrouter')
    await alias('native_api', 'asia-northeast-1')
    await expect(alias()).rejects.toMatchObject({ code: '23505' })
  })

  it('고정 대응 표시 자료와 해시는 manifest 순서를 유지하고 빈 대응도 검증한다', async () => {
    const first = await alias()
    const second = await alias('openrouter', null, evidence, modelRevisionId, 'second-preview')
    const reader = new DbCatalogPublicationRepository(f.database.db)
    const read = await reader.readData(await publish([second.id, first.id]))
    expect(read.modelAliases).toEqual([
      { modelId: catalog.models[0]!.id, providerModelId: 'second-preview' },
      { modelId: catalog.models[0]!.id, providerModelId: 'raw-model-preview' },
    ])
    expect(read.contentHashes.modelAliases).toBe(await hash(read.modelAliases))
    const empty = await reader.readData(await publish([]))
    expect(empty.modelAliases).toEqual([])
    expect(empty.contentHashes.modelAliases).toBe(await hash([]))
  })

  it('0017 적용 전의 모델 대응 원문·해시·현재 포인터를 그대로 유지한다', async () => {
    const client = new PGlite()
    try {
      await client.waitReady
      for (const file of readdirSync('drizzle')
        .filter((file) => /^\d{4}_.*\.sql$/.test(file) && Number(file.slice(0, 4)) < 17)
        .sort())
        await client.exec(readFileSync('drizzle/' + file, 'utf8'))
      await seedPlatformIdentity({ client, db: drizzle({ client }), close: () => client.close() })
      const original = await seedEvidence(client)
      const revisionId = randomUUID()
      const aliasId = randomUUID()
      await client.query(
        `insert into reference_revisions (id,scope,scope_key,kind,logical_key,payload_version,payload,content_hash,evidence_ids,created_by)
        values ($1,'public','public','model','model:legacy',1,$2::jsonb,$3,$4,$5)`,
        [
          revisionId,
          JSON.stringify(catalog.models[0]),
          await hash(catalog.models[0]),
          [original.evidenceId],
          USER_ID,
        ],
      )
      await client.query(
        `insert into model_aliases (id,source_id,provider_model_id,model_revision_id,content_hash,approved_by)
        values ($1,$2,'legacy-raw',$3,$4,$5)`,
        [aliasId, original.sourceId, revisionId, 'a'.repeat(64), USER_ID],
      )
      const query =
        'select id,source_id,provider_model_id,model_revision_id,content_hash,approved_by,approved_at from model_aliases'
      const before = (await client.query(query)).rows
      const heads = (await client.query('select * from catalog_release_heads')).rows
      await client.exec(readFileSync('drizzle/0017_model_identity_contract.sql', 'utf8'))
      expect((await client.query(query)).rows).toEqual(before)
      expect((await client.query('select * from catalog_release_heads')).rows).toEqual(heads)
      expect(
        (await client.query('select channel,region,evidence_ids from model_aliases')).rows,
      ).toEqual([{ channel: null, region: null, evidence_ids: [] }])
    } finally {
      await client.close()
    }
  })

  it('지정 릴리스에 고정한 승인 대응만 실제 저장소에서 조회한다', async () => {
    const first = await alias()
    const releaseId = await publish([first.id])
    const view = await new ListModelCatalog({
      referenceData: new DbReferenceDataRepository(f.database.db),
      catalogs: new DbModelCatalogRepository(f.database.db),
    }).execute({ releaseId })
    if (!view.ok) throw new Error(JSON.stringify(view.error))
    expect(
      visibleModels(view.value.models, 'raw-model-preview', 'catalog').map((row) => row.id),
    ).toEqual([catalog.models[0]!.id])
    const nextRevisionId = randomUUID()
    await f.database.client.query(
      `insert into reference_revisions (id,scope,scope_key,kind,logical_key,payload_version,payload,content_hash,evidence_ids,created_by)
      values ($1,'public','public','model',$2,1,$3::jsonb,$4,$5,$6)`,
      [
        nextRevisionId,
        `model:${catalog.models[1]!.id}`,
        JSON.stringify(catalog.models[1]),
        await hash(catalog.models[1]),
        [evidence.evidenceId],
        USER_ID,
      ],
    )
    await alias('native_api', null, evidence, nextRevisionId)
    const repo = new DrizzleIngestionRepository(f.database.db)
    expect(await repo.modelMappings(evidence.sourceId, releaseId, { kind: 'public' })).toEqual([
      {
        sourceId: evidence.sourceId,
        providerModelId: 'raw-model-preview',
        channel: 'native_api',
        region: null,
        modelId: catalog.models[0]!.id,
        modelRevisionId,
        aliasId: first.id,
      },
    ])
    expect(await repo.modelMappings(evidence.sourceId, null, { kind: 'public' })).toEqual([])
    expect(
      await repo.modelMappings(evidence.sourceId, '2026-06-workbook', { kind: 'public' }),
    ).toEqual([])
  })

  it('실행을 만들 때 현재 대응 릴리스를 고정하고 포인터가 바뀌어도 과거 실행을 변경하지 않는다', async () => {
    const mapping = await alias()
    const releaseId = await publish([mapping.id])
    const repo = new DrizzleIngestionRepository(f.database.db)
    const firstRunId = randomUUID()
    const run = {
      id: firstRunId,
      sourceId: evidence.sourceId,
      scope: { kind: 'public' as const },
      trigger: 'manual' as const,
      dedupKey: 'identity-' + firstRunId,
      parserVersion: 'price-file/1',
      status: 'pending' as const,
      pageCount: 0,
      recordCount: 0,
      lastErrorCode: null,
      requestId: 'identity-test',
      createdBy: USER_ID,
    }
    await repo.insertRun(run)
    await f.database.client.query(
      'update catalog_release_heads set current_release_id=$1,generation=generation+1,updated_by=$2 where scope_key=$3',
      [releaseId, USER_ID, 'public'],
    )
    expect((await repo.findRun(firstRunId))!.modelMappingReleaseId).toBe('2026-06-workbook')
    const secondRunId = randomUUID()
    await repo.insertRun({ ...run, id: secondRunId, dedupKey: 'identity-' + secondRunId })
    expect((await repo.findRun(secondRunId))!.modelMappingReleaseId).toBe(releaseId)
  })

  it('조직 출처가 공개 모델을 가리켜도 해당 대응을 공개 manifest에 발행할 수 없다', async () => {
    const internal = await seedEvidence(f.database.client, 'org:' + ORG_ID)
    const mapping = await alias('native_api', null, internal)
    await expect(publish([mapping.id])).rejects.toMatchObject({ code: '23514' })
  })

  it('서버 writer도 제출한 공개 범위 대신 실제 대응의 조직 출처를 확인한다', async () => {
    const internal = await seedEvidence(f.database.client, 'org:' + ORG_ID)
    const mapping = await alias('native_api', null, internal)
    const writer = new DrizzleCatalogPublicationWriter(f.database.db)
    const model = {
      id: modelRevisionId,
      scope: { kind: 'public' as const },
      logicalKey: `model:${catalog.models[0]!.id}`,
      model: catalog.models[0]! as ModelRegistration,
      contentHash: await hash(catalog.models[0]),
      evidenceIds: [evidence.evidenceId],
    }
    const before = await f.database.client.query('select id from reference_releases')
    await expect(
      writer
        .insertRelease({
          releaseId: 'invalid-scope',
          scope: { kind: 'public' },
          title: '범위 검사',
          currency: 'USD',
          priceAsOf: '2026-10',
          verification: 'unverified',
          releaseDocument: release,
          releaseHash: await hash(release),
          modelCatalogDocument: catalog,
          catalogHash: await hash(catalog),
          basePublicReleaseId: null,
          contractPolicy: null,
          changeSetRevisionId: randomUUID(),
          approvalId: randomUUID(),
          items: [{ revisionId: modelRevisionId, logicalKey: model.logicalKey }],
          publishedBy: { kind: 'user', userId: USER_ID },
          publishedAt: new Date(),
          modelIdentity: {
            models: [model],
            aliases: [{ ...mapping, scope: { kind: 'public' }, contentHash: await hash(mapping) }],
          },
        })
        .catch((error: { code?: string }) => error.code),
    ).resolves.toBe('INTEGRITY_VIOLATION')
    expect((await f.database.client.query('select id from reference_releases')).rows).toEqual(
      before.rows,
    )
  })
})
