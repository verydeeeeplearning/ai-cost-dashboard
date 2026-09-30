import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createBillingApiRoutes } from '@/infrastructure/http/routes/billing-api'
import { callRoute } from '../../support/http'
import { createProjectHttpFixture } from '../../support/project-http'
import { ORG_ID, SECOND_ORG_ID } from '../../support/platform-db'

type Fixture = Awaited<ReturnType<typeof createProjectHttpFixture>>

const HEADER =
  'external_account_id,period_start,period_end,record_kind,source_record_id,cost_kind,amount,currency,component'
const CSV = [
  HEADER,
  'acct,2026-09-01,2026-09-02,cost,r1,reported_cost,12.5,USD,charge',
  'acct,2026-09-02,2026-09-03,cost,r2,reported_cost,oops,USD,charge',
  'acct,2026-09-03,2026-09-04,cost,r3,reported_cost,3,USD,tax',
].join('\n')

const CLEAN = [HEADER, 'acct,2026-09-01,2026-09-02,cost,r1,reported_cost,12.5,USD,charge'].join(
  '\n',
)

interface Detail {
  readonly import: {
    readonly id: string
    readonly status: string
    readonly errorCount: number
    readonly fileHash: string
  }
  readonly duplicate: boolean
  readonly records: readonly { readonly rowNumber: number }[]
  readonly nextCursor: number | null
}

describe('실적 파일 입력과 조회 API M5·M6(2C 7-3, Task 7.8)', () => {
  let f: Fixture
  let routes: ReturnType<typeof createBillingApiRoutes>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
    routes = createBillingApiRoutes(f.deps)
  })
  afterEach(async () => f.database.close())

  const m5 = (body: unknown, organizationId = ORG_ID, key: string = randomUUID()) =>
    callRoute(
      routes.M5,
      f.request(`/api/organizations/${organizationId}/billing/imports`, 'POST', body, key),
      { organizationId },
    )
  const list = (organizationId = ORG_ID) =>
    callRoute(routes.M5L, f.request(`/api/organizations/${organizationId}/billing/imports`), {
      organizationId,
    })
  const m7 = (importId: string, body: unknown, key: string = randomUUID()) =>
    callRoute(routes.M7, f.request(`/api/billing/imports/${importId}/confirm`, 'POST', body, key), {
      importId,
    })
  const m8 = (importId: string, body: unknown) =>
    callRoute(routes.M8, f.request(`/api/billing/imports/${importId}/reject`, 'POST', body), {
      importId,
    })
  const m6 = (importId: string, query = '') =>
    callRoute(routes.M6, f.request(`/api/billing/imports/${importId}${query}`), { importId })

  it('CSV를 미리보기 배치로 등록하고(201), 같은 원문은 기존 배치(200)이며, 배치 상세와 목록을 읽는다', async () => {
    // Arrange
    const body = { provider: 'openai', fileName: '청구.csv', content: CSV }

    // Act
    const created = await m5(body)
    const detail = created.body as Detail
    const again = await m5(body)
    const read = await m6(detail.import.id, '?cursor=2')
    const listed = await list()

    // Assert
    expect(created.status).toBe(201)
    expect(detail.import).toMatchObject({ status: 'previewed', errorCount: 1 })
    expect(again.status).toBe(200)
    expect((again.body as Detail).duplicate).toBe(true)
    expect(read.status).toBe(200)
    expect(read.headers.get('Cache-Control')).toBe('private, no-store')
    expect((read.body as Detail).records.map(({ rowNumber }) => rowNumber)).toEqual([3, 4])
    expect((listed.body as { items: { id: string }[] }).items.map(({ id }) => id)).toEqual([
      detail.import.id,
    ])
  })

  it('M7은 미리보기 배치를 확정하고 같은 멱등 키의 재요청은 같은 응답이며, 겹친 기간은 409와 현재 배치 ID를, M8은 반려를 반환한다', async () => {
    // Arrange
    const first = (await m5({ provider: 'openai', fileName: 'a.csv', content: CLEAN }))
      .body as Detail
    const second = (
      await m5({ provider: 'openai', fileName: 'b.csv', content: CLEAN.replace('r1', 'r1b') })
    ).body as Detail
    const other = (
      await m5({ provider: 'openai', fileName: 'c.csv', content: CLEAN.replace('acct', 'acct-2') })
    ).body as Detail
    const key = randomUUID()
    const confirmBody = { fileHash: first.import.fileHash, expectedCurrentImportIds: [] }

    // Act
    const confirmed = await m7(first.import.id, confirmBody, key)
    const replayed = await m7(first.import.id, confirmBody, key)
    const overlap = await m7(second.import.id, {
      fileHash: second.import.fileHash,
      expectedCurrentImportIds: [first.import.id],
    })
    const badBody = await m7(second.import.id, { fileHash: 'x', expectedCurrentImportIds: 'no' })
    const rejectedImport = await m8(other.import.id, { reason: '다른 계정의 파일' })

    // Assert
    expect(confirmed).toMatchObject({ status: 200, body: { import: { status: 'confirmed' } } })
    expect(replayed).toMatchObject({ status: 200, body: confirmed.body as object })
    expect(overlap).toMatchObject({
      status: 409,
      body: { code: 'ACTUAL_SOURCE_OVERLAP', details: { currentImportIds: [first.import.id] } },
    })
    expect(badBody.status).toBe(422)
    expect(rejectedImport).toMatchObject({ status: 200, body: { import: { status: 'rejected' } } })
  })

  it('알 수 없는 본문 필드는 400, 잘못된 cursor는 422, 파일 오류는 INVALID_IMPORT, 다른 조직과 형식이 틀린 ID는 404다', async () => {
    // Act
    const unknownField = await m5({ provider: 'openai', fileName: 'a.csv', content: CSV, x: 1 })
    const badFile = await m5({ provider: 'openai', fileName: 'a.csv', content: 'a,b\n1,2' })
    const created = (await m5({ provider: 'openai', fileName: 'a.csv', content: CSV }))
      .body as Detail
    const badCursor = await m6(created.import.id, '?cursor=-1')
    const otherOrganization = await m5(
      { provider: 'openai', fileName: 'a.csv', content: CSV },
      SECOND_ORG_ID,
    )
    const badId = await m6('not-a-uuid')
    const missing = await m6(randomUUID())

    // Assert
    expect(unknownField.status).toBe(400)
    expect(badFile).toMatchObject({ status: 422, body: { code: 'INVALID_IMPORT' } })
    expect(badCursor.status).toBe(422)
    expect(otherOrganization.status).toBe(404)
    expect(badId.status).toBe(404)
    expect(missing.status).toBe(404)
  })
})
