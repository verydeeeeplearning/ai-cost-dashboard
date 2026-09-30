import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createProjectHttpFixture } from '../../support/project-http'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../support/platform-db'
import { priceRevisionInput } from '../../support/price-revision'
import { priceRevisionOf } from '@/domain/platform/catalog/price-revision'
import { seedApprovedRevision } from '../../support/publication-db'

const hash = 'a'.repeat(64)
describe('발행 DB 기반의 범위와 불변성', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
  })
  afterEach(async () => f?.database.close())

  it('기존 번들은 원문 해시를 유지한 bootstrap manifest·항목·공개 포인터를 갖는다', async () => {
    const result = await f.database.client.query<{
      id: string
      content_hash: string
      release_hash: string
      catalog_hash: string
      source: string
      generation: number
      revision_id: string
      scope_key: string
    }>(`select r.id, r.content_hash, m.manifest->>'releaseHash' as release_hash,
         m.manifest->>'catalogHash' as catalog_hash, m.source, h.generation,
         i.revision_id, i.scope_key
       from reference_releases r join model_catalogs c on c.release_id=r.id
       join catalog_release_manifests m on m.release_id=r.id
       join catalog_release_items i on i.release_id=r.id
       join catalog_release_heads h on h.current_release_id=r.id
       where r.is_default`)
    expect(result.rows).toHaveLength(1)
    const row = result.rows[0]!
    expect(row).toMatchObject({ source: 'bootstrap', generation: 1, scope_key: 'public' })
    expect(row.release_hash).toBe(row.content_hash)
    expect(row.catalog_hash).toMatch(/^[a-f0-9]{64}$/)
    expect(row.revision_id).toMatch(/^[a-f0-9-]{36}$/)
  })

  it.each([
    'reference_releases',
    'model_catalogs',
    'reference_revisions',
    'catalog_release_manifests',
    'catalog_release_items',
  ])('%s의 원문 변경·삭제·전체 삭제를 거부한다', async (table) => {
    const assignments: Record<string, string> = {
      reference_releases: "content='{}'::jsonb",
      model_catalogs: "content='{}'::jsonb",
      reference_revisions: "payload='{}'::jsonb",
      catalog_release_manifests: "manifest='{}'::jsonb",
      catalog_release_items: "logical_key='changed'",
    }
    await expect(
      f.database.client.query('update ' + table + ' set ' + assignments[table]),
    ).rejects.toMatchObject({ code: 'P0001' })
    await expect(f.database.client.query('delete from ' + table)).rejects.toMatchObject({
      code: 'P0001',
    })
    await expect(f.database.client.query('truncate ' + table + ' cascade')).rejects.toMatchObject({
      code: 'P0001',
    })
  })

  it('조직 FK와 범위 키·공개 기본값 제약이 다른 조직 또는 조직 기본값을 거부한다', async () => {
    const insert = (scope: string, organizationId: string | null, isDefault = false) =>
      f.database.client.query(
        `insert into reference_releases
        (id,scope,organization_id,title,currency,price_as_of,verification,is_default,content,content_hash,loaded_by_source)
        values ($1,$2,$3,'범위 확인','USD','2026-09','unverified',$4,'{}'::jsonb,$5,'bundle')`,
        ['scope-' + randomUUID(), scope, organizationId, isDefault, hash],
      )
    await expect(insert('organization', randomUUID())).rejects.toMatchObject({ code: '23503' })
    await expect(insert('organization', ORG_ID, true)).rejects.toMatchObject({ code: '23514' })
    await expect(
      f.database.client.query(
        `insert into catalog_release_heads
      (scope_key,organization_id,current_release_id,generation)
      values ($1,$2,'2026-06-workbook',1)`,
        ['org:' + ORG_ID, SECOND_ORG_ID],
      ),
    ).rejects.toMatchObject({ code: '23514' })
  })

  it('공개 manifest에는 조직 항목을 연결할 수 없다', async () => {
    const id = randomUUID()
    await f.database.client.query(
      `insert into reference_revisions
      (id,scope,organization_id,scope_key,kind,logical_key,payload_version,payload,content_hash,evidence_ids,created_by)
      values ($1,'organization',$2,$3,'infrastructure','private-gpu',1,'{}'::jsonb,$4,'{}'::uuid[],$5)`,
      [id, ORG_ID, 'org:' + ORG_ID, hash, USER_ID],
    )
    await expect(
      f.database.client.query(
        `insert into catalog_release_items
      (release_id,revision_id,logical_key,scope_key)
      values ('2026-06-workbook',$1,'private-gpu',$2)`,
        [id, 'org:' + ORG_ID],
      ),
    ).rejects.toMatchObject({ code: '23514' })
  })

  it('manifest와 연결 항목 또는 원문 해시가 다르면 같은 트랜잭션도 확정하지 못한다', async () => {
    const approved = await seedApprovedRevision(f.database.client)
    await expect(
      f.database.client.transaction(async (tx) => {
        await tx.query(
          `insert into reference_releases
        (id,scope,title,currency,price_as_of,verification,content,content_hash,loaded_by_source)
        values ('invalid-manifest','public','검증','USD','2026-09','unverified','{}',$1,'publication')`,
          [hash],
        )
        await tx.query(
          "insert into model_catalogs (release_id,content,content_hash) values ('invalid-manifest','{}',$1)",
          [hash],
        )
        await tx.query(
          `insert into catalog_release_manifests
        (release_id,scope_key,source,change_set_revision_id,approval_id,manifest,content_hash,published_by)
        values ('invalid-manifest','public','publication',$1,$2,$3,$4,$5)`,
          [
            approved.revisionId,
            approved.approvalId,
            {
              schemaVersion: 1,
              releaseHash: hash,
              catalogHash: 'b'.repeat(64),
              referenceRevisionIds: [],
            },
            hash,
            USER_ID,
          ],
        )
      }),
    ).rejects.toMatchObject({ code: '23514' })
    expect(
      (
        await f.database.client.query(
          "select id from reference_releases where id='invalid-manifest'",
        )
      ).rows,
    ).toHaveLength(0)
  })

  it('현재 포인터의 범위·양의 generation·발행 여부를 검사하고 공개 기본값과 동기화한다', async () => {
    await expect(
      f.database.client.query(
        "update catalog_release_heads set generation=0 where scope_key='public'",
      ),
    ).rejects.toMatchObject({ code: '23514' })
    await expect(
      f.database.client.query('update reference_releases set is_default=false where is_default'),
    ).rejects.toMatchObject({ code: '23514' })
    await expect(
      f.database.client.query(
        `insert into catalog_release_heads
      (scope_key,organization_id,current_release_id,generation)
      values ($1,$2,'2026-06-workbook',1)`,
        ['org:' + ORG_ID, ORG_ID],
      ),
    ).rejects.toMatchObject({ code: '23514' })
  })

  it('현재 릴리스 철회와 대체 포인터 전환은 같은 범위의 유효한 릴리스만 허용한다', async () => {
    await expect(
      f.database.client.query(
        `insert into catalog_release_withdrawals
      (id,release_id,scope_key,replacement_release_id,reason,withdrawn_by,request_id)
      values ($1,'2026-06-workbook','public','2026-06-workbook','철회',$2,'withdraw-request')`,
        [randomUUID(), USER_ID],
      ),
    ).rejects.toMatchObject({ code: '23514' })
  })

  it('조직 포인터 2개는 공개 기본값과 각각 독립적이며 다른 조직의 발행을 참조하지 못한다', async () => {
    for (const [id, organizationId] of [
      ['org-one', ORG_ID],
      ['org-two', SECOND_ORG_ID],
    ]) {
      await f.database.client.transaction(async (tx) => {
        await tx.query(
          `insert into reference_releases
          (id,scope,organization_id,title,currency,price_as_of,verification,content,content_hash,loaded_by_source)
          values ($1,'organization',$2,'조직 번들','USD','2026-09','unverified','{"schemaVersion":2}'::jsonb,$3,'bundle')`,
          [id, organizationId, hash],
        )
        await tx.query(
          "insert into model_catalogs (release_id,content,content_hash) values ($1,'{}'::jsonb,$2)",
          [id, hash],
        )
        await tx.query(
          'insert into catalog_release_heads (scope_key,organization_id,current_release_id,generation) values ($1,$2,$3,1)',
          ['org:' + organizationId, organizationId, id],
        )
      })
    }
    expect(
      (await f.database.client.query('select id from reference_releases where is_default')).rows,
    ).toEqual([{ id: '2026-06-workbook' }])
    expect(
      (await f.database.client.query('select count(*)::int as count from catalog_release_heads'))
        .rows,
    ).toEqual([{ count: 3 }])
    await expect(
      f.database.client.query(
        'update catalog_release_heads set current_release_id=$1,generation=2 where scope_key=$2',
        ['org-two', 'org:' + ORG_ID],
      ),
    ).rejects.toMatchObject({ code: '23514' })
  })

  it('새 가격 개정은 원문 숫자·통화·근거를 확인하고 null 값을 정상 가격으로 저장하지 않는다', async () => {
    const payload = { rate: '0', unitQuantity: '1', currency: null }
    await expect(
      f.database.client.query(
        `insert into reference_revisions
      (id,scope,scope_key,kind,logical_key,payload_version,payload,content_hash,evidence_ids,created_by)
      values ($1,'public','public','price','zero-price',1,$2::jsonb,$3,'{}'::uuid[],$4)`,
        [randomUUID(), payload, hash, USER_ID],
      ),
    ).rejects.toMatchObject({ code: '23514' })
  })

  it('수집 출처의 설정 변경은 정체성을 유지하고 모델 대응은 다른 조직을 연결하지 않는다', async () => {
    const source = randomUUID()
    await f.database.client.query(
      `insert into catalog_sources
      (id,kind,scope_key,organization_id,connector_type,parser_version,freshness_hours)
      values ($1,'price',$2,$3,'manual_csv','1',24)`,
      [source, 'org:' + ORG_ID, ORG_ID],
    )
    await f.database.client.query('update catalog_sources set enabled=true where id=$1', [source])
    await expect(
      f.database.client.query(
        'update catalog_sources set organization_id=$1,scope_key=$2 where id=$3',
        [SECOND_ORG_ID, 'org:' + SECOND_ORG_ID, source],
      ),
    ).rejects.toMatchObject({ code: 'P0001' })
    const model = randomUUID()
    await f.database.client.query(
      `insert into reference_revisions
      (id,scope,scope_key,kind,logical_key,payload_version,payload,content_hash,created_by)
      values ($1,'public','public','model','model-a',1,'{}'::jsonb,$2,$3)`,
      [model, hash, USER_ID],
    )
    await f.database.client.query(
      `insert into model_aliases
      (id,source_id,provider_model_id,model_revision_id,content_hash,approved_by)
      values ($1,$2,'provider/model-full-id',$3,$4,$5)`,
      [randomUUID(), source, model, hash, USER_ID],
    )
    const otherModel = randomUUID()
    await f.database.client.query(
      `insert into reference_revisions
      (id,scope,organization_id,scope_key,kind,logical_key,payload_version,payload,content_hash,created_by)
      values ($1,'organization',$2,$3,'model','other-model',1,'{}'::jsonb,$4,$5)`,
      [otherModel, SECOND_ORG_ID, 'org:' + SECOND_ORG_ID, hash, USER_ID],
    )
    await expect(
      f.database.client.query(
        `insert into model_aliases
      (id,source_id,provider_model_id,model_revision_id,content_hash,approved_by)
      values ($1,$2,'other/model',$3,$4,$5)`,
        [randomUUID(), source, otherModel, hash, USER_ID],
      ),
    ).rejects.toMatchObject({ code: '23514' })
  })

  it('공개 출처의 모델 대응에는 조직 전용 모델을 연결하지 못한다', async () => {
    const source = randomUUID(),
      model = randomUUID()
    await f.database.client.query(
      `insert into catalog_sources
      (id,kind,scope_key,connector_type,parser_version,freshness_hours)
      values ($1,'price','public','models_api','1',24)`,
      [source],
    )
    await f.database.client.query(
      `insert into reference_revisions
      (id,scope,organization_id,scope_key,kind,logical_key,payload_version,payload,content_hash,created_by)
      values ($1,'organization',$2,$3,'model','private-model',1,'{}'::jsonb,$4,$5)`,
      [model, ORG_ID, 'org:' + ORG_ID, hash, USER_ID],
    )
    await expect(
      f.database.client.query(
        `insert into model_aliases
      (id,source_id,provider_model_id,model_revision_id,content_hash,approved_by)
      values ($1,$2,'private/model',$3,$4,$5)`,
        [randomUUID(), source, model, hash, USER_ID],
      ),
    ).rejects.toMatchObject({ code: '23514' })
  })

  it.each([
    ['01', '0'],
    ['1.000', '-0.00'],
    ['1000000.000000', '1.50'],
  ])(
    '도메인이 허용한 원문 수량 %s와 단가 %s를 DB에서도 변경하지 않고 보존한다',
    async (quantity, rate) => {
      const id = randomUUID(),
        evidence = randomUUID()
      const payload = priceRevisionOf(
        priceRevisionInput({
          id,
          logicalKey: id,
          unitQuantity: quantity,
          rate,
          evidenceIds: [evidence],
        }),
      )
      await f.database.client.query(
        `insert into reference_revisions
        (id,scope,scope_key,kind,logical_key,payload_version,payload,content_hash,evidence_ids,created_by)
        values ($1::uuid,'public','public','price',$1::text,1,$2::jsonb,$3,$4::uuid[],$5)`,
        [id, payload, hash, [evidence], USER_ID],
      )
      expect(
        (
          await f.database.client.query(
            `select payload->>'unitQuantity' as quantity,payload->>'rate' as rate
        from reference_revisions where id=$1`,
            [id],
          )
        ).rows,
      ).toEqual([{ quantity, rate }])
    },
  )
})
