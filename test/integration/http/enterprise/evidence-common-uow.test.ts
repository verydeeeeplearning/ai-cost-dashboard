import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { PlatformError } from '@/application/platform/platform-errors'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { BundledEnterprisePublicEvidenceReader } from '@/infrastructure/enterprise/bundled-public-evidence-reader'
import {
  createEnterpriseEvidenceRoutes,
  type EnterpriseEvidenceApiDependencies,
} from '@/infrastructure/http/routes/enterprise-evidence-api'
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

describe('근거 API와 공통 Enterprise transaction 연결', () => {
  let f: Awaited<ReturnType<typeof createEnterpriseEvidenceFlow>>
  let deps: EnterpriseEvidenceApiDependencies
  beforeEach(async () => {
    f = await createEnterpriseEvidenceFlow()
    const config = parsePlatformConfig({
      DATABASE_URL: 'postgresql://postgres@localhost:3180/integration?sslmode=disable',
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
      CLERK_SECRET_KEY: 'sk_test_fixture',
    })
    if (!config.ok) throw new Error('합성 설정 오류')
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(f.database.db)
    deps = {
      config: config.config,
      requestId: randomUUID,
      now: () => 1000,
      log: () => undefined,
      currentActor: { current: async () => f.actor },
      requestNow: () => new Date(f.deps.clock.now()),
      evidenceUow: unitOfWork,
      evidenceReadUow: unitOfWork,
      currentAccess: new DrizzleEnterpriseCurrentAccessReader(f.database.db),
      clock: f.deps.clock,
      hasher: f.deps.hasher,
      ids: f.deps.ids,
      evidenceWriterEnabled: true,
      idempotency: {
        store: new DrizzleIdempotencyStore(f.database.db),
        unitOfWork,
        hasher: f.deps.hasher,
      },
      publicEvidence: new BundledEnterprisePublicEvidenceReader(),
      recordEvidenceAudit: recordAuditEvent,
    }
  })
  afterEach(async () => f.database.close())
  const sourceBody = () => ({
    context: f.context,
    sourceId: null,
    expected: { revisionId: null, generation: 0 },
    correction: null,
    fields: {
      sourceKind: 'synthetic_fixture',
      publisher: '합성 시험',
      sourceLocation: 'document:fixture',
      accessMethod: 'link',
      sourceUnit: null,
      sourceSchemaVersion: 'fixture/1',
      catalogSourceId: null,
    },
  })
  it('저장·공통 감사·멱등을 함께 고정하고 재전송은 중복 없이 현재 역할을 확인한다', async () => {
    const routes = createEnterpriseEvidenceRoutes(deps)
    const key = randomUUID()
    const send = () =>
      callRoute(
        routes.evidenceRevise,
        request('/api/enterprise/evidence/sources', 'POST', sourceBody(), key),
      )
    const first = await send()
    expect(first.status).toBe(201)
    expect(await send()).toMatchObject({ status: 201, body: first.body })
    expect((await f.database.client.query('select action from audit_events')).rows).toEqual([
      { action: 'enterprise.evidence.source_created' },
    ])
    await f.database.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    expect(await send()).toMatchObject({ status: 403 })
    expect(
      (await f.database.client.query('select id from enterprise_evidence_sources')).rows,
    ).toHaveLength(1)
  })
  it('감사 422도 업무 행을 되돌리고 실패 멱등 응답만 저장한다', async () => {
    const routes = createEnterpriseEvidenceRoutes({
      ...deps,
      recordEvidenceAudit: async () => {
        throw new PlatformError('VALIDATION_FAILED')
      },
    })
    expect(
      await callRoute(
        routes.evidenceRevise,
        request('/api/enterprise/evidence/sources', 'POST', sourceBody()),
      ),
    ).toMatchObject({ status: 422 })
    expect(
      (await f.database.client.query('select id from enterprise_evidence_sources')).rows,
    ).toHaveLength(0)
    expect((await f.database.client.query('select id from audit_events')).rows).toHaveLength(0)
    expect(
      (
        await f.database.client.query(
          "select response_status from idempotency_keys where status='completed'",
        )
      ).rows,
    ).toEqual([{ response_status: 422 }])
  })
  it('readonly 상태 조회와 고정 binding은 새 권한 reader에서 철회를 확인한다', async () => {
    await f.seed()
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(f.database.db)
    await unitOfWork.readSnapshot(async ({ evidence }) => {
      expect(await evidence.getSourceState(f.context, f.state.id)).toMatchObject({
        state: 'available',
      })
      expect('saveSourceState' in evidence).toBe(false)
    })
    const routes = createEnterpriseEvidenceRoutes(deps)
    const search = new URLSearchParams({
      dataMode: 'demo',
      evidenceScope: 'organization',
      applicabilityScope: 'organization',
      dataType: 'telemetry',
      applicabilityRevisionId: f.applicability.id,
      targetRevisionId: f.query.targetRevisionId,
    })
    const send = () =>
      callRoute(
        routes.evidenceReadFixed,
        request(`/api/organizations/${ORG_ID}/enterprise/evidence/${f.evidence.id}?${search}`),
        { organizationId: ORG_ID, evidenceRevisionId: f.evidence.id },
      )
    expect(await send()).toMatchObject({ status: 200, body: { current: { state: 'available' } } })
    await f.database.client.query(
      'delete from memberships where organization_id=$1 and user_id=$2',
      [ORG_ID, USER_ID],
    )
    expect(await send()).toMatchObject({ status: 404, body: { code: 'NOT_FOUND' } })
  })
})
