import type { OutcomeDefinitionFields } from '@/application/enterprise/use-cases/service-outcomes'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createEnterpriseServiceRoutes } from '@/infrastructure/http/routes/enterprise-services-api'
import { createEnterpriseServiceOutcomeRoutes } from '@/infrastructure/http/routes/enterprise-service-outcomes-api'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { createProjectHttpFixture } from '../../../support/project-http'
import { callRoute, type RouteHandler } from '../../../support/http'
import { ORG_ID, SECOND_ORG_ID } from '../../../support/platform-db'
import type { OutcomeDefinitionRevision } from '@/domain/enterprise/outcome-definition'
import type { WorkloadRequirementRevision } from '@/domain/enterprise/workload-requirement'
import type { BusinessServiceViewDto } from '@/application/enterprise/dtos/services'
const period = {
  start: '2026-10-01T00:00:00Z',
  end: '2027-01-01T00:00:00Z',
  timeZone: 'Asia/Seoul',
}
const serviceFields = {
  dataMode: 'demo',
  name: '합성 상담 서비스',
  purpose: '완료 요청을 평가',
  ownerRole: '서비스 책임자',
  consumerScope: '합성 조직',
  organizationalUnitId: null,
  effectivePeriod: period,
}
const definitionFields: OutcomeDefinitionFields = {
  status: 'complete',
  outcomeKind: 'completion',
  outcomeUnit: '처리완료',
  unit: 'request',
  period,
  populationId: 'inquiries-q4',
  deduplicationRule: 'outcome_id',
  completionRule: '완료 상태의 고유 요청',
  qualityRule: null,
  sloRule: null,
  maxAttempts: 2,
  reworkDeadline: period.end,
  humanReviewPolicy: '완료 검수',
  failurePolicy: '실패 제외',
}
describe('서비스 결과 정의·요구 조건 실제 HTTP 고정 연결', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>,
    services: ReturnType<typeof createEnterpriseServiceRoutes>,
    outcomes: ReturnType<typeof createEnterpriseServiceOutcomeRoutes>,
    view: BusinessServiceViewDto
  beforeEach(async () => {
    f = await createProjectHttpFixture()
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(f.database.db)
    const deps = {
      ...f.deps,
      unitOfWork,
      idempotency: { ...f.deps.idempotency, unitOfWork },
      capabilities: enterpriseCapabilities({ services: true }),
    }
    services = createEnterpriseServiceRoutes(deps)
    outcomes = createEnterpriseServiceOutcomeRoutes(deps)
    const created = await callRoute(
      services.servicesCreate,
      f.request('/api/services', 'POST', serviceFields),
      { organizationId: ORG_ID },
    )
    expect(created.status).toBe(201)
    view = created.body as BusinessServiceViewDto
  })
  afterEach(async () => f.database.close())
  const send = (
    handler: RouteHandler,
    body: unknown,
    key: string = randomUUID(),
    organizationId = ORG_ID,
  ) =>
    callRoute(handler, f.request('/api/services/outcomes', 'POST', body, key), {
      organizationId,
      serviceId: view.service.id,
    })
  const definition = (
    fields = definitionFields,
    parentRevisionId: string | null = null,
    key?: string,
  ) =>
    send(
      outcomes.serviceOutcomeSave,
      { dataMode: 'demo', kind: 'outcome_definition', fields, parentRevisionId },
      key,
    )
  async function requirement(
    def: OutcomeDefinitionRevision,
    parentRevisionId: string | null = null,
  ) {
    return send(outcomes.serviceOutcomeSave, {
      dataMode: 'demo',
      kind: 'requirement',
      parentRevisionId,
      fields: {
        definitionRevisionId: def.id,
        status: 'complete',
        period,
        populationId: def.populationId,
        unit: def.unit,
        minimumQualityScore: null,
        maximumE2eMs: null,
        maximumAttempts: 2,
      },
    })
  }
  const read = (kind: string, revisionId: string, organizationId = ORG_ID) =>
    callRoute(
      outcomes.serviceOutcomeRead,
      f.request(`/api/services/outcomes/${revisionId}?dataMode=demo&kind=${kind}`),
      { organizationId, serviceId: view.service.id, revisionId },
    )
  const activate = (
    definition: OutcomeDefinitionRevision,
    requirement: WorkloadRequirementRevision,
  ) =>
    send(services.serviceRevise, {
      ...serviceFields,
      lifecycleState: 'active',
      outcomeDefinitionRevisionIds: [definition.id],
      requirementRevisionId: requirement.id,
      expectedRevisionId: view.revision.id,
      expectedGeneration: view.service.generation,
    })
  it('수동 정의·요구 개정 저장→서비스 활성화는 정확한 고정 참조를 채택하고 이전 개정은 보존한다', async () => {
    const first = await definition()
    expect(first.status).toBe(201)
    const def = first.body as OutcomeDefinitionRevision
    const needed = await requirement(def)
    expect(needed.status).toBe(201)
    const req = needed.body as WorkloadRequirementRevision
    const adopted = await activate(def, req)
    expect(adopted.status).toBe(201)
    expect(adopted.body).toMatchObject({
      revision: {
        lifecycleState: 'active',
        outcomeDefinitionRevisionIds: [def.id],
        requirementRevisionId: req.id,
      },
    })
    const original = await callRoute(
      services.serviceRead,
      f.request(`/api/services/${view.service.id}?dataMode=demo&revisionId=${view.revision.id}`),
      { organizationId: ORG_ID, serviceId: view.service.id },
    )
    expect(original.body).toMatchObject({ revision: view.revision })
    const corrected = await definition(
      { ...definitionFields, completionRule: '명시 검수 완료' },
      def.id,
    )
    expect(corrected.status).toBe(201)
    expect(corrected.body).toMatchObject({
      entityId: def.entityId,
      parentRevisionId: def.id,
      revisionNo: 2,
    })
    expect((await read('outcome_definition', def.id)).body).toEqual(def)
    const current = await callRoute(
      services.serviceRead,
      f.request(`/api/services/${view.service.id}?dataMode=demo`),
      { organizationId: ORG_ID, serviceId: view.service.id },
    )
    expect(current.body).toMatchObject({
      revision: { outcomeDefinitionRevisionIds: [def.id], requirementRevisionId: req.id },
    })
    const audit = await f.database.client.query<{ details: unknown }>(
      'select details from audit_events where action=$1',
      ['enterprise.outcome_definition_revised'],
    )
    expect(audit.rows).toHaveLength(2)
    expect(JSON.stringify(audit.rows)).not.toContain('명시 검수 완료')
  })
  it('오래된 부모·미완성 활성화·서버 metadata 위조는 저장과 head를 변경하지 않는다', async () => {
    const draft = await definition({ ...definitionFields, status: 'draft', completionRule: null })
    expect(draft.status).toBe(201)
    const def = draft.body as OutcomeDefinitionRevision
    const missing = await send(services.serviceRevise, {
      ...serviceFields,
      lifecycleState: 'active',
      outcomeDefinitionRevisionIds: [def.id],
      requirementRevisionId: null,
      expectedRevisionId: view.revision.id,
      expectedGeneration: 1,
    })
    expect(missing.status).toBe(422)
    expect(
      (
        await f.database.client.query(
          'select current_revision_id from business_services where id=$1',
          [view.service.id],
        )
      ).rows[0],
    ).toEqual({ current_revision_id: view.revision.id })
    expect((await definition(definitionFields, def.id)).status).toBe(201)
    expect(await definition(definitionFields, def.id)).toMatchObject({
      status: 409,
      body: { code: 'STALE_REVISION' },
    })
    expect(
      await send(outcomes.serviceOutcomeSave, {
        dataMode: 'demo',
        kind: 'outcome_definition',
        fields: definitionFields,
        parentRevisionId: null,
        createdBy: randomUUID(),
      }),
    ).toMatchObject({ status: 400 })
  })
  it('동일 키는 원래 개정을 반환하고 현재 역할 회수·다른 조직 조회를 거부한다', async () => {
    const key = randomUUID()
    const saved = await definition(definitionFields, null, key)
    expect(saved.status).toBe(201)
    expect((await definition(definitionFields, null, key)).body).toEqual(saved.body)
    await f.role('viewer')
    expect(await definition(definitionFields, null, key)).toMatchObject({
      status: 403,
      body: { code: 'FORBIDDEN' },
    })
    expect(
      await read('outcome_definition', (saved.body as OutcomeDefinitionRevision).id, SECOND_ORG_ID),
    ).toMatchObject({ status: 404 })
    expect(
      (await f.database.client.query('select id from outcome_definition_revisions')).rows,
    ).toHaveLength(1)
  })
  it('명시 공급 요구는 기존 개정을 보존하고 저장·재조회·멱등·부모 충돌·현재 권한을 대사합니다', async () => {
    const def = (await definition()).body as OutcomeDefinitionRevision
    const original = (await requirement(def)).body as WorkloadRequirementRevision
    const supplyChain = {
      format: 'workload-supply-chain-requirement',
      version: 1,
      languages: ['ko'],
      capabilities: ['tool_calling'],
      minimumContextTokens: 16000,
      policy: {
        processingRegions: ['KR'],
        storageRegions: ['KR'],
        maximumRetentionDays: 30,
        allowsTraining: false,
        requiresTenantIsolation: true,
        allowedLicenses: ['commercial'],
      },
    }
    const fields = {
      definitionRevisionId: def.id,
      status: 'complete',
      period,
      populationId: def.populationId,
      unit: def.unit,
      minimumQualityScore: null,
      maximumE2eMs: null,
      maximumAttempts: 2,
      supplyChain,
    }
    const legacy = { dataMode: 'demo', kind: 'requirement', parentRevisionId: original.id, fields }
    expect(await send(outcomes.serviceOutcomeSave, legacy)).toMatchObject({ status: 400 })
    const body = { ...legacy, contractVersion: 'token-supply-chain/1' },
      key = randomUUID()
    const saved = await send(outcomes.serviceOutcomeSave, body, key)
    expect(saved.status).toBe(201)
    const updated = saved.body as WorkloadRequirementRevision
    expect(updated).toMatchObject({
      schemaVersion: 1,
      parentRevisionId: original.id,
      revisionNo: 2,
      supplyChain,
    })
    expect((await read('requirement', updated.id)).body).toEqual(updated)
    expect((await read('requirement', original.id)).body).toEqual(original)
    expect(original).not.toHaveProperty('supplyChain')
    expect((await send(outcomes.serviceOutcomeSave, body, key)).body).toEqual(updated)
    expect(await send(outcomes.serviceOutcomeSave, body)).toMatchObject({
      status: 409,
      body: { code: 'STALE_REVISION' },
    })
    await f.role('viewer')
    expect(await send(outcomes.serviceOutcomeSave, body, key)).toMatchObject({ status: 403 })
    expect(await read('requirement', updated.id, SECOND_ORG_ID)).toMatchObject({ status: 404 })
  })
  it('등록 감사 SQL 실패는 정의 개정·감사·멱등 완료를 같은 transaction에서 rollback한다', async () => {
    await f.database.client.exec(
      "create function reject_service_outcome_audit() returns trigger language plpgsql as $$ begin raise exception 'local audit failure'; end $$; create trigger reject_service_outcome_audit before insert on audit_events for each row execute function reject_service_outcome_audit()",
    )
    const key = randomUUID()
    const result = await definition(definitionFields, null, key)
    expect(result).toMatchObject({ status: 500, body: { code: 'INTEGRITY_VIOLATION' } })
    expect(
      (await f.database.client.query('select id from outcome_definition_revisions')).rows,
    ).toHaveLength(0)
    expect(
      (await f.database.client.query('select key from idempotency_keys where key=$1', [key])).rows,
    ).toHaveLength(0)
  })
})
