import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createChangeSetFixture, type ChangeSetFixture } from '../../support/change-set-fixture'
import { USER_ID } from '../../support/platform-db'

const BUNDLE_HASH = '160fe2268ada95add0d961b9fcf052e9c2567d617e1a8b9ccc684dc7fcea32cc'
const PRICE = { rate: '2.5', unitQuantity: '1000000', currency: 'USD' }

describe('가격 개정의 공급업체 시장 차원 열(0009)', () => {
  let fixture: ChangeSetFixture

  beforeEach(async () => {
    fixture = await createChangeSetFixture()
  })
  afterEach(async () => fixture.database.close())

  async function insert(kind: string, payload: object): Promise<string> {
    const id = randomUUID()
    await fixture.database.client.query(
      `insert into reference_revisions
       (id,scope,scope_key,kind,logical_key,payload_version,payload,content_hash,evidence_ids,created_by)
       values ($1,'public','public',$2,$3,1,$4::jsonb,$5,$6::uuid[],$7)`,
      [
        id,
        kind,
        `key-${id}`,
        payload,
        'b'.repeat(64),
        kind === 'price' ? [randomUUID()] : [],
        USER_ID,
      ],
    )
    return id
  }
  const columns = async (id: string) =>
    (
      await fixture.database.client.query(
        `select vendor_channel, quantization, service_tier, price_kind
         from reference_revisions where id=$1`,
        [id],
      )
    ).rows[0]

  it('시장 차원이 없는 기존 가격 개정은 직판·표준·목록가로 조회하고, 가격이 아닌 개정은 비워 둔다', async () => {
    // Act
    const legacy = await insert('price', PRICE)
    const model = await insert('model', { name: 'x' })

    // Assert
    expect(await columns(legacy)).toEqual({
      vendor_channel: 'direct',
      quantization: null,
      service_tier: 'standard',
      price_kind: 'list',
    })
    expect(await columns(model)).toEqual({
      vendor_channel: null,
      quantization: null,
      service_tier: null,
      price_kind: null,
    })
  })

  it('가격 개정의 시장 차원을 조회 열로 제공하고, 허용하지 않은 값은 저장하지 않는다', async () => {
    // Act
    const priority = await insert('price', {
      ...PRICE,
      market: { vendorChannel: 'csp_managed', quantization: 'fp8', serviceTier: 'priority' },
    })
    const invalid = insert('price', { ...PRICE, market: { serviceTier: 'gold' } })

    // Assert
    expect(await columns(priority)).toEqual({
      vendor_channel: 'csp_managed',
      quantization: 'fp8',
      service_tier: 'priority',
      price_kind: 'list',
    })
    await expect(invalid).rejects.toMatchObject({ code: '23514' })
  })

  it('마이그레이션 뒤에도 번들 기준 버전의 내용 해시와 기존 개정 해시가 바뀌지 않는다', async () => {
    // Act
    const releases = await fixture.database.client.query<{ content_hash: string }>(
      "select content_hash from reference_releases where id='2026-06-workbook'",
    )
    const stale = await fixture.database.client.query(
      `select id from reference_revisions
       where kind='infrastructure' and content_hash <> encode(sha256(convert_to(catalog_canonical_json(payload), 'UTF8')), 'hex')`,
    )

    // Assert
    expect(releases.rows).toEqual([{ content_hash: BUNDLE_HASH }])
    expect(stale.rows).toEqual([])
  })
})
