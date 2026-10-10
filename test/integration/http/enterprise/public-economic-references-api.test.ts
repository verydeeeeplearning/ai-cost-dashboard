import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createPublicEconomicReferenceRoutes } from '@/infrastructure/http/routes/enterprise-public-economic-references-api'
import { PublishedPublicEconomicRegistry } from '@/infrastructure/enterprise/published-public-economic-registry'
import { DrizzlePublishedPublicEconomicBindingReader } from '@/infrastructure/db/repositories/published-public-economic-binding-reader'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { ReadPublicEconomicAccess } from '@/application/enterprise/use-cases/read-public-economic-access'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { createProjectHttpFixture } from '../../../support/project-http'
import { callRoute } from '../../../support/http'
import { ORG_ID, USER_ID } from '../../../support/platform-db'

const base = `/api/organizations/${ORG_ID}/enterprise/public-economic-references`
const params = { organizationId: ORG_ID },
  at = '2026-10-10T00:00:00.000Z'
const body = {
  dataMode: 'demo',
  reference: { kind: 'gpu_price', revisionId: 'gpu-prices-2026-10', itemId: 'aws-h100-on-demand' },
  purpose: 'cost_estimate',
  period: { start: at, end: '2026-11-10T00:00:00.000Z', timeZone: 'Asia/Seoul' },
  expectedUnit: 'gpu_hour',
  expectedCurrency: 'USD',
  conditions: { region: 'us-east-1' },
  temporalPolicy: 'snapshot_reference',
}

describe('공개 경제 자료 등록부·적합성 HTTP', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>,
    reader: PublishedPublicEconomicRegistry
  let routes: ReturnType<typeof createPublicEconomicReferenceRoutes>
  beforeAll(async () => {
    f = await createProjectHttpFixture()
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(f.database.db)
    reader = new PublishedPublicEconomicRegistry(
      new DrizzlePublishedPublicEconomicBindingReader(f.database.db as unknown as PlatformDatabase),
    )
    routes = createPublicEconomicReferenceRoutes({
      ...f.deps,
      unitOfWork,
      idempotency: { ...f.deps.idempotency, unitOfWork },
      reader,
      access: new ReadPublicEconomicAccess(unitOfWork),
      clock: { now: () => at },
    })
  })
  afterAll(async () => {
    await f?.database.close()
  })
  it('조직 권한 아래 기존과 새 공개 고정본을 같은 자료군 8개에 반환한다', async () => {
    const result = await callRoute(routes.inventory, f.request(base + '?dataMode=demo'), params)
    expect(result.status).toBe(200)
    expect((result.body as { items: unknown[] }).items).toHaveLength(8)
    expect(result.headers.get('cache-control')).toContain('no-store')
  })
  it('추가된 임금 자료도 HTTP에서 출처 권리 확인 전에는 수치를 반환하지 않는다', async () => {
    const usage: Partial<typeof body> = { ...body }
    delete usage.reference
    const result = await callRoute(
      routes.inputs,
      f.request(base + '/inputs', 'POST', {
        ...usage,
        kind: 'labor_statistics',
        purpose: 'labor_estimate',
        expectedUnit: 'KRW/worker/month',
        expectedCurrency: 'KRW',
        conditions: { region: '전국' },
      }),
      params,
    )
    expect(result.status).toBe(200)
    expect(result.headers.get('cache-control')).toContain('no-store')
    expect(result.body).toMatchObject({
      items: [
        {
          metadata: { revisionId: 'moel-labor-2025-2026-02-26' },
          input: null,
          inputStatus: 'restricted',
        },
      ],
    })
    expect(JSON.stringify(result.body)).not.toContain('4205000')
  })
  it('검사는 저장·발행 없이 참고용 판단과 원래 날짜를 반환한다', async () => {
    const before = (
      await f.database.client.query<{ n: number }>('select count(*)::int as n from audit_events')
    ).rows[0]!.n
    const result = await callRoute(
      routes.inspect,
      f.request(base + '/inspect', 'POST', body),
      params,
    )
    expect(result.status).toBe(200)
    expect(result.body).toMatchObject({
      metadata: { timestamps: { retrievedAt: '2026-09-29' }, sourceRevisionId: null },
      assessment: { status: 'reference_only', canEstimate: false },
    })
    expect(
      (await f.database.client.query<{ n: number }>('select count(*)::int as n from audit_events'))
        .rows[0]!.n,
    ).toBe(before)
    const quality = await callRoute(
      routes.inspect,
      f.request(base + '/inspect', 'POST', { ...body, purpose: 'customer_quality' }),
      params,
    )
    expect((quality.body as { assessment: { reasons: string[] } }).assessment.reasons).toContain(
      'PURPOSE_NOT_SUPPORTED',
    )
  })
  it('고정 항목 ID 입력 없이 조건으로 후보를 찾고 사용권 미확인 수치를 노출하지 않는다', async () => {
    const usage: Partial<typeof body> = { ...body }
    delete usage.reference
    const requestBody = {
      ...usage,
      kind: 'gpu_price',
      conditions: {
        provider: 'AWS',
        hardwareId: 'h100',
        region: 'us-east-1',
        pricingCondition: 'on_demand',
      },
    }
    const before = (
      await f.database.client.query<{ n: number }>('select count(*)::int as n from audit_events')
    ).rows[0]!.n
    const result = await callRoute(
      routes.inputs,
      f.request(base + '/inputs', 'POST', requestBody),
      params,
    )
    expect(result.status).toBe(200)
    expect(result.headers.get('cache-control')).toContain('no-store')
    expect(result.body).toMatchObject({
      selection: 'candidates_only',
      items: [
        { metadata: { itemId: 'aws-h100-on-demand' }, input: null, inputStatus: 'restricted' },
      ],
    })
    expect(JSON.stringify(result.body)).not.toContain('6.88')
    expect(
      (await f.database.client.query<{ n: number }>('select count(*)::int as n from audit_events'))
        .rows[0]!.n,
    ).toBe(before)
    expect(
      (
        await callRoute(
          routes.inputs,
          f.request(base + '/inputs', 'POST', { ...requestBody, reference: body.reference }),
          params,
        )
      ).status,
    ).toBe(400)
    expect(
      (
        await callRoute(
          routes.inputs,
          f.request(base + '/inputs', 'POST', { ...requestBody, kind: 'secret_customer_data' }),
          params,
        )
      ).status,
    ).toBe(422)
  })
  it('후보 조회 중 조직 자격이 회수되면 공개 입력 응답도 반환하지 않는다', async () => {
    const usage: Partial<typeof body> = { ...body }
    delete usage.reference
    const read = reader.listFixedItems.bind(reader)
    vi.spyOn(reader, 'listFixedItems').mockImplementationOnce(async (request) => {
      const value = await read(request)
      await f.database.client.query(
        "update memberships set status='removed', removed_at=now() where organization_id=$1 and user_id=$2",
        [ORG_ID, USER_ID],
      )
      return value
    })
    try {
      expect(
        (
          await callRoute(
            routes.inputs,
            f.request(base + '/inputs', 'POST', { ...usage, kind: 'gpu_price' }),
            params,
          )
        ).status,
      ).toBe(404)
    } finally {
      await f.database.client.query(
        "update memberships set status='active', removed_at=null where organization_id=$1 and user_id=$2",
        [ORG_ID, USER_ID],
      )
    }
  })
  it('중복 query·임의 URL·잘못된 origin을 거부하고 조회 중 자격 회수도 적용한다', async () => {
    expect(
      (
        await callRoute(
          routes.inventory,
          f.request(base + '?dataMode=demo&dataMode=customer'),
          params,
        )
      ).status,
    ).toBe(400)
    expect(
      (
        await callRoute(
          routes.inspect,
          f.request(base + '/inspect', 'POST', { ...body, sourceUrl: 'https://customer.invalid' }),
          params,
        )
      ).status,
    ).toBe(400)
    const request = f.request(base + '/inspect', 'POST', body)
    request.headers.set('Origin', 'https://other.invalid')
    expect((await callRoute(routes.inspect, request, params)).status).toBe(403)
    const read = reader.readFixed.bind(reader)
    vi.spyOn(reader, 'readFixed').mockImplementationOnce(async (request) => {
      const value = await read(request)
      await f.database.client.query(
        "update memberships set status='removed', removed_at=now() where organization_id=$1 and user_id=$2",
        [ORG_ID, USER_ID],
      )
      return value
    })
    try {
      expect(
        (await callRoute(routes.inspect, f.request(base + '/inspect', 'POST', body), params))
          .status,
      ).toBe(404)
    } finally {
      await f.database.client.query(
        "update memberships set status='active', removed_at=null where organization_id=$1 and user_id=$2",
        [ORG_ID, USER_ID],
      )
    }
  })
})
