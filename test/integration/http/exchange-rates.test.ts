import { createHash, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'
import { DrizzleFxRevisionStore } from '@/infrastructure/db/repositories/fx-revision-store'
import { createExchangeRateApiRoutes } from '@/infrastructure/http/routes/exchange-rate-api'
import { callRoute } from '../../support/http'
import { createProjectHttpFixture } from '../../support/project-http'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../support/platform-db'

type Fixture = Awaited<ReturnType<typeof createProjectHttpFixture>>
interface FxItem {
  readonly revisionId: string
  readonly rate: string
  readonly asOf: string
  readonly provider: string
  readonly scope: string
  readonly stale: boolean
}

/** 요청 시각(HTTP_NOW)은 2026-09-28이다. 기준일이 7일보다 오래되면 오래된 자료로 표시한다. */
async function storeFx(f: Fixture, scope: ReferenceScope, rate: string, asOf: string) {
  const id = randomUUID()
  await new DrizzleFxRevisionStore(f.database.db).addVerified([
    {
      id,
      scope,
      logicalKey: 'fx:USD:KRW',
      payload: {
        from: 'USD',
        to: 'KRW',
        rate,
        asOf,
        provider: scope.kind === 'public' ? 'ECB' : 'organization',
      },
      contentHash: createHash('sha256')
        .update(`${JSON.stringify(scope)}${rate}${asOf}`)
        .digest('hex'),
      evidenceIds: [],
      createdBy:
        scope.kind === 'public'
          ? { kind: 'system', source: 'catalog_cron' }
          : { kind: 'user', userId: USER_ID },
      createdAt: new Date('2026-09-28T00:00:00.000Z'),
    },
  ])
  return id
}

describe('환율 조회·조직 수동 기준·기본 정책 API L1~L4(2C 6-3)', () => {
  let f: Fixture
  let routes: ReturnType<typeof createExchangeRateApiRoutes>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
    routes = createExchangeRateApiRoutes(f.deps)
  })
  afterEach(async () => f.database.close())

  const l1 = (query = '') =>
    callRoute(routes.L1, new Request(`https://example.test/api/exchange-rates${query}`))
  const l2 = (organizationId = ORG_ID) =>
    callRoute(routes.L2, f.request(`/api/organizations/${organizationId}/exchange-rates`), {
      organizationId,
    })
  const l3 = (body: unknown, organizationId = ORG_ID, key?: string) =>
    callRoute(
      routes.L3,
      f.request(`/api/organizations/${organizationId}/exchange-rates`, 'POST', body, key),
      { organizationId },
    )
  const l4 = (body: unknown, organizationId = ORG_ID) =>
    callRoute(
      routes.L4,
      f.request(`/api/organizations/${organizationId}/exchange-rate-policy`, 'PATCH', body),
      { organizationId },
    )
  const manual = {
    from: 'USD',
    to: 'KRW',
    rate: '1400.00',
    asOf: '2026-09-27',
    reason: '재무팀 월말 기준 환율',
  }
  const audits = async (action: string) =>
    (
      await f.database.client.query<{ reason: string | null; details: Record<string, unknown> }>(
        'select reason, details from audit_events where action = $1 order by id',
        [action],
      )
    ).rows

  it('L1은 익명으로 공개 fx 개정을 최신 기준일부터 반환하고, 7일보다 오래된 기준일을 표시하며, 자료가 없으면 명시 상태다', async () => {
    // Arrange
    const empty = await l1('?from=USD&to=KRW')
    const recent = await storeFx(f, { kind: 'public' }, '1355.05', '2026-09-25')
    await storeFx(f, { kind: 'public' }, '1388.1', '2026-09-18')
    await storeFx(f, { kind: 'organization', organizationId: ORG_ID }, '1400', '2026-09-27')

    // Act
    const listed = await l1('?from=USD&to=KRW')
    const until = await l1('?from=USD&to=KRW&asOf=2026-09-20')

    // Assert
    expect(empty).toMatchObject({ status: 200, body: { status: 'no_data', items: [] } })
    expect(listed.status).toBe(200)
    expect(listed.body).toMatchObject({ from: 'USD', to: 'KRW', status: 'available' })
    expect((listed.body as { items: FxItem[] }).items).toEqual([
      expect.objectContaining({
        revisionId: recent,
        rate: '1355.05',
        asOf: '2026-09-25',
        provider: 'ECB',
        scope: 'public',
        stale: false,
      }),
      expect.objectContaining({ rate: '1388.1', stale: true }),
    ])
    expect((until.body as { items: FxItem[] }).items.map(({ asOf }) => asOf)).toEqual([
      '2026-09-18',
    ])
  })

  it('L1은 USD 기준이 아닌 방향, 형식이 틀린 날짜, 정의하지 않은 조건을 422로 거부한다', async () => {
    // Act
    const results = await Promise.all([
      l1('?from=EUR&to=KRW'),
      l1('?from=USD&to=krw'),
      l1('?from=USD&to=KRW&asOf=2026-9-1'),
      l1('?from=USD&to=KRW&provider=ECB'),
    ])

    // Assert
    expect(results.map(({ status }) => status)).toEqual([422, 422, 422, 422])
  })

  it('L3은 관리자가 사유와 함께 조직 수동 기준을 만들고, 같은 값은 새 개정을 만들지 않으며, 감사 기록을 남긴다', async () => {
    // Act
    const created = await l3(manual)
    const repeated = await l3({ ...manual, rate: '1400' })

    // Assert
    expect(created.status).toBe(201)
    expect(created.body).toMatchObject({
      created: true,
      revision: {
        rate: '1400',
        asOf: '2026-09-27',
        provider: 'organization',
        scope: 'organization',
        stale: false,
      },
    })
    expect(repeated).toMatchObject({ status: 200, body: { created: false } })
    expect((repeated.body as { revision: FxItem }).revision.revisionId).toBe(
      (created.body as { revision: FxItem }).revision.revisionId,
    )
    expect(await audits('fx.manual_created')).toEqual([
      {
        reason: '재무팀 월말 기준 환율',
        details: {
          revisionId: (created.body as { revision: FxItem }).revision.revisionId,
          rate: '1400',
          asOf: '2026-09-27',
        },
      },
    ])
  })

  it('L3은 USD 기준이 아닌 방향, 0 이하의 값, 요청일보다 뒤의 기준일, 빈 사유를 422로 거부하고, 편집자는 403이다', async () => {
    // Act
    const invalid = await Promise.all([
      l3({ ...manual, from: 'EUR' }),
      l3({ ...manual, rate: '0' }),
      l3({ ...manual, asOf: '2026-09-29' }),
      l3({ ...manual, asOf: '2026-02-30' }),
      l3({ ...manual, reason: ' ' }),
      l3({ ...manual, to: 'USD' }),
    ])
    await f.role('editor')
    const editor = await l3(manual)

    // Assert
    expect(invalid.map(({ status }) => status)).toEqual([422, 422, 422, 422, 422, 422])
    expect(editor.status).toBe(403)
  })

  it('L2는 조직 구성원에게 기본 정책과 조직 수동 기준을 반환하고, 구성원이 아니면 404다', async () => {
    // Arrange
    await l3(manual)
    await f.role('viewer')

    // Act
    const listed = await l2()
    const other = await l2(SECOND_ORG_ID)

    // Assert
    expect(listed.status).toBe(200)
    expect(listed.body).toMatchObject({
      policy: { revisionId: null, generation: 0 },
      defaultRevision: null,
      items: [expect.objectContaining({ rate: '1400', provider: 'organization' })],
    })
    expect(other.status).toBe(404)
  })

  it('L4는 예상 정책이 같을 때만 기본 환율을 공개 ECB 또는 같은 조직의 수동 기준으로 바꾸고, 감사 기록을 남긴다', async () => {
    // Arrange
    const ecb = await storeFx(f, { kind: 'public' }, '1355.05', '2026-09-25')
    const own = ((await l3(manual)).body as { revision: FxItem }).revision.revisionId

    // Act
    const first = await l4({ expectedRevisionId: null, revisionId: ecb })
    const stale = await l4({ expectedRevisionId: null, revisionId: own })
    const second = await l4({ expectedRevisionId: ecb, revisionId: own })
    const listed = await l2()

    // Assert
    expect(first).toMatchObject({ status: 200, body: { revisionId: ecb, generation: 1 } })
    expect(stale).toMatchObject({
      status: 409,
      body: { code: 'FX_POLICY_CONFLICT', details: { currentRevisionId: ecb } },
    })
    expect(second).toMatchObject({ status: 200, body: { revisionId: own, generation: 2 } })
    expect(listed.body).toMatchObject({
      policy: { revisionId: own, generation: 2 },
      defaultRevision: { revisionId: own, rate: '1400' },
    })
    expect(await audits('fx.policy_changed')).toEqual([
      { reason: null, details: { previousRevisionId: '', revisionId: ecb, generation: 1 } },
      { reason: null, details: { previousRevisionId: ecb, revisionId: own, generation: 2 } },
    ])
  })

  it('L4는 다른 조직의 수동 기준과 없는 개정을 같은 422로 거부하고, 편집자는 403이다', async () => {
    // Arrange
    const others = await storeFx(
      f,
      { kind: 'organization', organizationId: SECOND_ORG_ID },
      '1500',
      '2026-09-27',
    )

    // Act
    const other = await l4({ expectedRevisionId: null, revisionId: others })
    const missing = await l4({ expectedRevisionId: null, revisionId: randomUUID() })
    await f.role('editor')
    const editor = await l4({ expectedRevisionId: null, revisionId: null })

    // Assert
    expect(other).toMatchObject({
      status: 422,
      body: { fieldErrors: [{ path: 'revisionId', code: 'FX_REVISION_NOT_FOUND' }] },
    })
    expect(missing).toMatchObject({
      status: 422,
      body: { fieldErrors: [{ path: 'revisionId', code: 'FX_REVISION_NOT_FOUND' }] },
    })
    expect(editor.status).toBe(403)
  })
})
