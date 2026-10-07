import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createEnterpriseEvidenceRoutes,
  type EnterpriseEvidenceApiDependencies,
} from '@/infrastructure/http/routes/enterprise-evidence-api'
import { BundledEnterprisePublicEvidenceReader } from '@/infrastructure/enterprise/bundled-public-evidence-reader'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { PlatformError } from '@/application/platform/platform-errors'
import type { AuditAction } from '@/domain/platform/audit/audit-action'
import { createEnterpriseEvidenceFlow } from '../../../support/enterprise-evidence-flow'
import { callRoute } from '../../../support/http'
import { ORG_ID, USER_ID } from '../../../support/platform-db'
const request = (path: string, method = 'GET', body?: unknown, key = randomUUID()) =>
  new Request(`https://example.test${path}`, {
    method,
    headers:
      method === 'GET'
        ? {}
        : {
            Origin: 'https://example.test',
            Authorization: 'Bearer fixture-token',
            'Content-Type': 'application/json',
            'Idempotency-Key': key,
          },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
const path = '/api/enterprise/evidence/sources'
describe('근거 HTTP의 실제 저장·감사·멱등과 시연 경계', () => {
  let f: Awaited<ReturnType<typeof createEnterpriseEvidenceFlow>>,
    deps: EnterpriseEvidenceApiDependencies,
    routes: ReturnType<typeof createEnterpriseEvidenceRoutes>
  beforeEach(async () => {
    f = await createEnterpriseEvidenceFlow()
    const config = parsePlatformConfig({
      DATABASE_URL: 'postgresql://postgres@localhost:3181/evidence?sslmode=disable',
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
      CLERK_SECRET_KEY: 'sk_test_fixture',
    })
    if (!config.ok) throw new Error('시험 설정 오류')
    deps = {
      config: config.config,
      requestId: randomUUID,
      now: () => 1000,
      log: () => undefined,
      currentActor: { current: async () => f.actor },
      requestNow: () => new Date(f.deps.clock.now()),
      evidenceUow: f.uow,
      evidenceReadUow: f.readUow,
      currentAccess: f.currentAccess,
      clock: f.deps.clock,
      hasher: f.deps.hasher,
      ids: f.deps.ids,
      evidenceWriterEnabled: true,
      idempotency: {
        store: new DrizzleIdempotencyStore(f.database.db),
        unitOfWork: { run: f.run },
        hasher: f.deps.hasher,
      },
      publicEvidence: new BundledEnterprisePublicEvidenceReader(),
      recordEvidenceAudit: (context, event, audit) =>
        recordAuditEvent(context, { ...event, action: event.action as AuditAction }, audit),
    }
    routes = createEnterpriseEvidenceRoutes(deps)
  })
  afterEach(async () => f.database.close())
  const body = () => ({
    context: f.context,
    sourceId: null,
    expected: { revisionId: null, generation: 0 },
    correction: null,
    fields: {
      sourceKind: 'synthetic_fixture',
      publisher: '합성 시연 작성자',
      sourceLocation: 'document:demo-fixture',
      accessMethod: 'link',
      sourceUnit: null,
      sourceSchemaVersion: 'fixture/1',
      catalogSourceId: null,
    },
  })
  it('요청의 서버 작성자 라벨을 거부하고 source와 감사와 멱등 완료를 같은 transaction에서 저장한다', async () => {
    expect(
      await callRoute(
        routes.evidenceRevise,
        request(path, 'POST', { ...body(), createdBy: USER_ID }),
      ),
    ).toMatchObject({ status: 400 })
    const created = await callRoute(routes.evidenceRevise, request(path, 'POST', body()))
    expect(created).toMatchObject({
      status: 201,
      body: { source: { createdBy: USER_ID, revisionNo: 1 } },
    })
    expect((await f.database.client.query('select action from audit_events')).rows).toEqual([
      { action: 'enterprise.evidence.source_created' },
    ])
    expect(
      (
        await f.database.client.query(
          "select status from idempotency_keys where status='completed' and response_status=201",
        )
      ).rows,
    ).toHaveLength(1)
  })
  it('성공 재전송도 현재 권한을 확인하고 중복 source·감사를 생성하지 않는다', async () => {
    const key = randomUUID(),
      send = () => callRoute(routes.evidenceRevise, request(path, 'POST', body(), key))
    const first = await send()
    expect(first.status).toBe(201)
    expect(await send()).toMatchObject({ status: first.status, body: first.body })
    await f.database.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    expect(await send()).toMatchObject({ status: 403, body: { code: 'FORBIDDEN' } })
    expect(
      (await f.database.client.query('select id from enterprise_evidence_sources')).rows,
    ).toHaveLength(1)
    expect((await f.database.client.query('select id from audit_events')).rows).toHaveLength(1)
  })
  it('감사 실패는 업무 저장과 멱등 성공을 함께 롤백한다', async () => {
    const broken = createEnterpriseEvidenceRoutes({
      ...deps,
      recordEvidenceAudit: vi.fn(async () => {
        throw new PlatformError('STORAGE_UNAVAILABLE')
      }),
    })
    expect(await callRoute(broken.evidenceRevise, request(path, 'POST', body()))).toMatchObject({
      status: 503,
      body: { code: 'STORAGE_UNAVAILABLE' },
    })
    expect(
      (await f.database.client.query('select id from enterprise_evidence_sources')).rows,
    ).toHaveLength(0)
    expect(
      (await f.database.client.query("select key from idempotency_keys where status='completed'"))
        .rows,
    ).toHaveLength(0)
  })
  it('고객 원문 연결과 비활성 writer는 새 저장을 차단한다', async () => {
    expect(
      await callRoute(
        routes.evidenceRevise,
        request(path, 'POST', { ...body(), context: { ...f.context, dataMode: 'customer' } }),
      ),
    ).toMatchObject({ status: 422, body: { code: 'ENGINE_VERSION_UNAVAILABLE' } })
    const disabled = createEnterpriseEvidenceRoutes({ ...deps, evidenceWriterEnabled: false })
    expect(await callRoute(disabled.evidenceRevise, request(path, 'POST', body()))).toMatchObject({
      status: 422,
    })
    expect(
      (await f.database.client.query('select id from enterprise_evidence_sources')).rows,
    ).toHaveLength(0)
  })
  it('고정 조회와 자료 목록은 조직 권한을 확인하고 실제 공개자료는 별도 참고 응답으로 제공한다', async () => {
    await f.seed()
    const search = new URLSearchParams({
      dataMode: 'demo',
      evidenceScope: 'organization',
      applicabilityScope: 'organization',
      dataType: 'telemetry',
      applicabilityRevisionId: f.applicability.id,
      targetRevisionId: f.query.targetRevisionId,
    })
    const fixed = await callRoute(
      routes.evidenceReadFixed,
      request(`/api/organizations/${ORG_ID}/enterprise/evidence/${f.evidence.id}?${search}`),
      { organizationId: ORG_ID, evidenceRevisionId: f.evidence.id },
    )
    expect(fixed).toMatchObject({
      status: 200,
      body: { syntheticDependency: true, current: { state: 'available' } },
    })
    expect(fixed.headers.get('cache-control')).toBe('private, no-store')
    const needs = await callRoute(
      routes.evidenceListRequired,
      request(
        `/api/organizations/${ORG_ID}/enterprise/evidence-needs?dataMode=demo&fixtureId=B-CASH`,
      ),
      { organizationId: ORG_ID },
    )
    expect(needs).toMatchObject({
      status: 200,
      body: { syntheticDependency: true, items: [{ status: 'missing' }] },
    })
    const publicRef = await callRoute(
      routes.evidencePublicReference,
      request(
        '/api/enterprise/evidence/public-references?kind=gpu_price&revisionId=gpu-prices-2026-10&entryId=aws-h100-on-demand&purpose=cost_reference',
      ),
    )
    expect(publicRef).toMatchObject({
      status: 200,
      body: {
        reference: { syntheticDependency: false, values: { hourlyPerGpu: '6.88' } },
        publicationAllowed: false,
      },
    })
    expect(
      await callRoute(
        routes.evidencePublicReference,
        request(
          '/api/enterprise/evidence/public-references?kind=gpu_price&revisionId=gpu-prices-2026-10&revisionId=latest&entryId=aws-h100-on-demand&purpose=cost_reference',
        ),
      ),
    ).toMatchObject({ status: 400 })
  })
})
