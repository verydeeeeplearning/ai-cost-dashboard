import { randomUUID } from 'node:crypto'
import { afterEach, describe, it, expect } from 'vitest'
import { createWorkloadMappingRoutes } from '@/infrastructure/http/routes/enterprise-workload-mapping-api'
import { createBudgetApiRoutes } from '@/infrastructure/http/routes/budget-api'
import { recordWorkloadMappingAudit } from '@/application/enterprise/use-cases/workload-mappings'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import type {
  WorkloadBindingFields,
  WorkloadBindingView,
  WorkloadSplitView,
} from '@/application/enterprise/dtos/workload-mapping'
import type { WorkloadRegistration } from '@/domain/enterprise/workload-mapping'
import { createWorkloadMappingFixture } from '../../../support/enterprise-workload-mapping'
import { seedWorkloadMappingEvidence } from '../../../support/workload-mapping-evidence'
import { mappingSource } from '../../../support/workload-mapping-fixtures'
import { fixedEvidenceRevision } from '../../../support/enterprise-evidence'
import { callRoute } from '../../../support/http'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../../support/platform-db'
const base = `/api/organizations/${ORG_ID}/enterprise`
let f: Awaited<ReturnType<typeof createWorkloadMappingFixture>>,
  routes: ReturnType<typeof createWorkloadMappingRoutes>,
  evidence: Awaited<ReturnType<typeof seedWorkloadMappingEvidence>>
afterEach(async () => {
  await f?.database.close()
})
async function setup(onQuery?: (q: string) => void) {
  f = await createWorkloadMappingFixture(onQuery)
  evidence = await seedWorkloadMappingEvidence(f)
  routes = createWorkloadMappingRoutes(f.deps)
}
function call(
  id: keyof typeof routes,
  path: string,
  method = 'GET',
  body?: unknown,
  key?: string,
  params: Record<string, string> = {},
) {
  return callRoute(routes[id], f.request(base + path, method, body, key), {
    organizationId: ORG_ID,
    ...params,
  })
}
async function fields() {
  const s = await f.unitOfWork.readSnapshot((tx) =>
    tx.workloadMappings.readScenarioSource(f.scope, {
      projectId: f.project.id,
      scenarioRevisionId: f.saved.revision.id,
    }),
  )
  return {
    projectId: f.project.id,
    scenarioRevisionId: f.saved.revision.id,
    expectedScenarioHeadRevisionId: s!.scenarioHeadRevisionId!,
    expectedInputHash: s!.inputHash,
    templateWorkloadId: s!.templateWorkloadIds[0]!,
    quantity: mappingSource.quantity,
    assumptionReason: '서버 합성 가정 100건',
  }
}
async function register(change: object = {}, key?: string) {
  const response = await call(
    'register',
    '/project-workloads',
    'POST',
    { dataMode: 'demo', fields: { ...(await fields()), ...change } },
    key,
  )
  expect(response.status, JSON.stringify(response.body)).toBe(201)
  return response.body as WorkloadRegistration
}
function bindingFields(r: WorkloadRegistration, multiple = false): WorkloadBindingFields {
  return {
    projectId: r.projectId,
    projectWorkloadId: r.projectWorkloadId,
    scenarioRevisionId: r.scenarioRevisionId,
    allocations: f.services.slice(0, multiple ? 2 : 1).map((s, i) => ({
      serviceId: s.service.id,
      serviceRevisionId: s.revision.id,
      quantity: multiple ? (i === 0 ? '60' : '30') : '100',
      share: multiple ? (i === 0 ? '0.6' : '0.3') : '1',
    })),
    unallocatedQuantity: multiple ? '10' : '0',
    unallocatedShare: multiple ? '0.1' : '0',
    evidence: evidence.refs.slice(0, multiple ? 2 : 1),
    splitPolicyRevisionId: null,
  }
}
async function createBinding(r: WorkloadRegistration, key?: string) {
  const fields = bindingFields(r),
    response = await call(
      'createBinding',
      '/workload-bindings',
      'POST',
      { dataMode: 'demo', fields },
      key,
    )
  expect(response.status, JSON.stringify(response.body)).toBe(201)
  return response.body as WorkloadBindingView
}
async function counts() {
  const rows = await f.database.client.query<{ counts: unknown }>(
    "select json_build_object('workloads',(select count(*) from project_workloads),'mappings',(select count(*) from project_workload_mappings),'registrations',(select count(*) from project_workload_registration_revisions),'bindings',(select count(*) from service_workload_bindings),'bindingRevisions',(select count(*) from service_workload_binding_revisions),'allocations',(select count(*) from service_workload_allocations),'policies',(select count(*) from workload_split_policies),'policyRevisions',(select count(*) from workload_split_policy_revisions),'policyAllocations',(select count(*) from workload_split_allocations),'audit',(select count(*) from audit_events)) as counts",
  )
  return rows.rows[0]!.counts
}
describe('mapping HTTP → same transaction typed stores / synthetic fixture', () => {
  it('registers stable UUID with server assumption labels and one idempotent registered audit', async () => {
    await setup()
    const body = { dataMode: 'demo', fields: await fields() },
      key = randomUUID(),
      first = await call('register', '/project-workloads', 'POST', body, key)
    expect(first.status, JSON.stringify(first.body)).toBe(201)
    const r = first.body as WorkloadRegistration
    expect(r).toMatchObject({
      quantityBasis: 'declared_assumption',
      syntheticDependency: true,
      quantity: { value: '100' },
    })
    expect(r.projectWorkloadId).not.toBe(r.templateWorkloadId)
    expect(await call('register', '/project-workloads', 'POST', body, key)).toMatchObject({
      status: 201,
      body: first.body,
    })
    expect(await counts()).toMatchObject({ workloads: 1, mappings: 1, registrations: 1 })
    const audit = await f.database.client.query<{
      action: string
      before_revision_id: string | null
      details: Record<string, unknown>
    }>('select action,before_revision_id,details from audit_events where target_id=$1', [
      r.projectWorkloadId,
    ])
    expect(audit.rows).toHaveLength(1)
    expect(audit.rows[0]).toMatchObject({
      action: 'enterprise.project_workload_registered',
      before_revision_id: null,
    })
    expect(audit.rows[0]?.details).not.toHaveProperty('quantity')
  })
  it('preserves legacy JSON/input hash/result and approved baseline amount through mapping and service rename', async () => {
    await setup()
    const budget = createBudgetApiRoutes(f.projectDeps),
      approved = await callRoute(
        budget.F2,
        f.request(`/api/projects/${f.project.id}/budget-baselines`, 'POST', {
          runId: f.saved.run.id,
          reason: '합성 고정 승인 금액 보존',
          expectedCurrentBaselineId: null,
        }),
        { projectId: f.project.id },
      )
    expect(approved.status, JSON.stringify(approved.body)).toBe(201)
    const snapshot = async () => ({
      scenario: (
        await f.database.client.query(
          'select input,input_hash from scenario_revisions where id=$1',
          [f.saved.revision.id],
        )
      ).rows,
      run: (
        await f.database.client.query(
          'select result_document,result_hash from calculation_runs where id=$1',
          [f.saved.run.id],
        )
      ).rows,
      baseline: (
        await f.database.client.query(
          'select snapshot,status from budget_baselines where project_id=$1',
          [f.project.id],
        )
      ).rows,
    })
    const before = await snapshot(),
      r = await register()
    await createBinding(r)
    const s = f.services[0]!
    await f.serviceCommands.revise(f.context, {
      scope: f.scope,
      serviceId: s.service.id,
      expectedRevisionId: s.revision.id,
      expectedGeneration: 1,
      fields: { ...f.serviceFields, name: '정정된 업무 이름' },
    })
    expect(await snapshot()).toEqual(before)
    expect((approved.body as { baseline?: unknown }).baseline ?? approved.body).not.toBeNull()
  })
  it('uses fixed typed policy for 60 + 30 + 10 and reads stored policy/binding after revisit', async () => {
    await setup()
    const r = await register(),
      fields = bindingFields(r, true),
      { splitPolicyRevisionId: unused, ...splitFields } = fields
    void unused
    const p = await call('createSplitPolicy', '/workload-split-policies', 'POST', {
      dataMode: 'demo',
      fields: { ...splitFields, reason: '합성 두 업무 분할' },
    })
    expect(p.status, JSON.stringify(p.body)).toBe(201)
    const policy = p.body as WorkloadSplitView
    expect(policy).toMatchObject({
      syntheticDependency: true,
      quantityBasis: 'declared_assumption',
      revision: { unallocatedQuantity: '10' },
    })
    const b = await call('createBinding', '/workload-bindings', 'POST', {
      dataMode: 'demo',
      fields: { ...fields, splitPolicyRevisionId: policy.revision.id },
    })
    expect(b.status, JSON.stringify(b.body)).toBe(201)
    const v = b.body as WorkloadBindingView
    expect(v.splitPolicy).toEqual({ entityId: policy.policy.id, revisionId: policy.revision.id })
    expect(
      await call(
        'readBinding',
        `/workload-bindings/${v.binding.id}?dataMode=demo`,
        'GET',
        undefined,
        undefined,
        { recordId: v.binding.id },
      ),
    ).toMatchObject({ status: 200, body: b.body })
    expect(
      await call(
        'readSplitPolicy',
        `/workload-split-policies/${policy.policy.id}?dataMode=demo`,
        'GET',
        undefined,
        undefined,
        { recordId: policy.policy.id },
      ),
    ).toMatchObject({ status: 200, body: p.body })
    expect(await counts()).toMatchObject({
      bindings: 1,
      bindingRevisions: 1,
      allocations: 2,
      policies: 1,
      policyRevisions: 1,
      policyAllocations: 2,
    })
  })
  it('rejects no policy, forged policy, duplicate full bindings and missing unallocated quantity without orphan rows', async () => {
    await setup()
    const r = await register(),
      fields = bindingFields(r, true),
      before = await counts()
    for (const change of [
      {},
      { splitPolicyRevisionId: randomUUID() },
      { allocations: fields.allocations.map((a) => ({ ...a, quantity: '100', share: '1' })) },
      { unallocatedQuantity: '0' },
      { evidence: [evidence.refs[0]!] },
    ]) {
      const response = await call('createBinding', '/workload-bindings', 'POST', {
        dataMode: 'demo',
        fields: { ...fields, ...change },
      })
      expect([404, 422], JSON.stringify(response.body)).toContain(response.status)
      expect(await counts()).toEqual(before)
    }
  })
  it('refuses policy allocation drift and stale correction; historical fixed revision remains readable', async () => {
    await setup()
    const r = await register(),
      v = await createBinding(r),
      body = {
        dataMode: 'demo',
        expectedRevisionId: v.revision.id,
        expectedGeneration: 1,
        fields: {
          ...bindingFields(r),
          allocations: [],
          unallocatedQuantity: '100',
          unallocatedShare: '1',
        },
      },
      first = await call(
        'reviseBinding',
        `/workload-bindings/${v.binding.id}/revisions`,
        'POST',
        body,
        undefined,
        { recordId: v.binding.id },
      )
    expect(first.status, JSON.stringify(first.body)).toBe(201)
    expect(
      await call(
        'reviseBinding',
        `/workload-bindings/${v.binding.id}/revisions`,
        'POST',
        body,
        undefined,
        { recordId: v.binding.id },
      ),
    ).toMatchObject({ status: 409, body: { code: 'STALE_REVISION' } })
    expect(
      await call(
        'readBinding',
        `/workload-bindings/${v.binding.id}?dataMode=demo&revisionId=${v.revision.id}`,
        'GET',
        undefined,
        undefined,
        { recordId: v.binding.id },
      ),
    ).toMatchObject({
      status: 200,
      body: { revision: { id: v.revision.id, allocations: v.revision.allocations } },
    })
    expect(await counts()).toMatchObject({ bindings: 1, bindingRevisions: 2, allocations: 1 })
  })
  it('does not auto-link equal template names in a second project and rejects cross-project UUID reuse', async () => {
    await setup()
    const first = await register(),
      p = await f.newProject(),
      saved = await f.scenario(p.id),
      s = await f.unitOfWork.readSnapshot((tx) =>
        tx.workloadMappings.readScenarioSource(f.scope, {
          projectId: p.id,
          scenarioRevisionId: saved.revision.id,
        }),
      )
    expect(s?.registeredWorkloads).toEqual([])
    const input = {
        ...(await fields()),
        projectId: p.id,
        scenarioRevisionId: saved.revision.id,
        expectedScenarioHeadRevisionId: s!.scenarioHeadRevisionId!,
        expectedInputHash: s!.inputHash,
      },
      bad = await call('register', '/project-workloads', 'POST', {
        dataMode: 'demo',
        fields: { ...input, projectWorkloadId: first.projectWorkloadId },
      })
    expect(bad.status).toBe(404)
    const second = await call('register', '/project-workloads', 'POST', {
      dataMode: 'demo',
      fields: input,
    })
    expect(second.status, JSON.stringify(second.body)).toBe(201)
    expect((second.body as WorkloadRegistration).projectWorkloadId).not.toBe(
      first.projectWorkloadId,
    )
    expect(await counts()).toMatchObject({ workloads: 2, mappings: 2, bindings: 0 })
  })
  it('rejects wrong organization/mode/source head/hash/template and forged actual/actor metadata', async () => {
    await setup()
    const input = await fields(),
      before = await counts()
    for (const change of [
      { expectedScenarioHeadRevisionId: randomUUID() },
      { expectedInputHash: 'f'.repeat(64) },
      { templateWorkloadId: 'unknown-template' },
      { projectId: randomUUID() },
    ]) {
      const result = await call('register', '/project-workloads', 'POST', {
        dataMode: 'demo',
        fields: { ...input, ...change },
      })
      expect([404, 409, 422]).toContain(result.status)
    }
    for (const extra of [
      { quantityBasis: 'observed' },
      { syntheticDependency: false },
      { createdBy: USER_ID },
      { payloadHash: 'a'.repeat(64) },
      { organizationId: SECOND_ORG_ID },
    ])
      expect(
        await call('register', '/project-workloads', 'POST', {
          dataMode: 'demo',
          fields: { ...input, ...extra },
        }),
      ).toMatchObject({ status: 400 })
    const r = await register()
    expect(
      await call(
        'registration',
        `/project-workloads/${r.projectWorkloadId}?dataMode=customer&scenarioRevisionId=${r.scenarioRevisionId}`,
        'GET',
        undefined,
        undefined,
        { projectWorkloadId: r.projectWorkloadId },
      ),
    ).toMatchObject({ status: 404 })
    expect(
      await callRoute(
        routes.source,
        f.request(
          base +
            `/projects/${f.project.id}/scenario-revisions/${r.scenarioRevisionId}/workload-source?dataMode=demo`,
        ),
        {
          organizationId: SECOND_ORG_ID,
          projectId: f.project.id,
          scenarioRevisionId: r.scenarioRevisionId,
        },
      ),
    ).toMatchObject({ status: 404 })
    expect(before).toMatchObject({ workloads: 0 })
  })
  it('replay checks current DB role despite stale actor and does not duplicate the binding', async () => {
    await setup()
    const r = await register(),
      key = randomUUID(),
      fields = bindingFields(r),
      first = await call(
        'createBinding',
        '/workload-bindings',
        'POST',
        { dataMode: 'demo', fields },
        key,
      )
    expect(first.status).toBe(201)
    expect(
      await call('createBinding', '/workload-bindings', 'POST', { dataMode: 'demo', fields }, key),
    ).toMatchObject({ status: 201, body: first.body })
    await f.database.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    expect(
      await call('createBinding', '/workload-bindings', 'POST', { dataMode: 'demo', fields }, key),
    ).toMatchObject({ status: 403 })
    expect(await counts()).toMatchObject({ bindings: 1, bindingRevisions: 1, allocations: 1 })
  })
  it('keeps historical read when process/internal_report revoked; blocks new store and replay', async () => {
    await setup()
    const r = await register(),
      key = randomUUID(),
      v = await createBinding(r, key),
      rights = fixedEvidenceRevision({
        ...evidence.rights,
        id: randomUUID(),
        revisionNo: 2,
        parentRevisionId: evidence.rights.id,
        permissions: {
          ...evidence.rights.permissions,
          process: 'denied' as const,
          internal_report: 'denied' as const,
        },
      })
    await f.unitOfWork.writeSnapshot((tx) =>
      tx.evidence.saveRightsRevision(evidence.context, {
        revision: rights,
        expectedRevisionId: evidence.rights.id,
        expectedGeneration: 1,
      }),
    )
    expect(
      await call(
        'readBinding',
        `/workload-bindings/${v.binding.id}?dataMode=demo`,
        'GET',
        undefined,
        undefined,
        { recordId: v.binding.id },
      ),
    ).toMatchObject({ status: 200 })
    const denied = await call(
      'createBinding',
      '/workload-bindings',
      'POST',
      { dataMode: 'demo', fields: bindingFields(r) },
      key,
    )
    expect([403, 422], JSON.stringify(denied.body)).toContain(denied.status)
    expect(await counts()).toMatchObject({ bindingRevisions: 1 })
  })
  it('registered audit failure rolls back workload identity/mapping/proof and binding/allocations', async () => {
    await setup()
    const failing = () =>
        createWorkloadMappingRoutes({
          ...f.deps,
          audit: async (ctx, c, tx) => {
            await recordWorkloadMappingAudit(ctx, c, tx)
            throw new Error('합성 감사 실패')
          },
        }),
      normal = routes,
      before = await counts()
    routes = failing()
    const input = await fields(),
      key = randomUUID(),
      result = await call(
        'register',
        '/project-workloads',
        'POST',
        { dataMode: 'demo', fields: input },
        key,
      )
    expect(result.status).toBe(500)
    expect(await counts()).toEqual(before)
    expect(
      (await f.database.client.query('select * from idempotency_keys where key=$1', [key])).rows,
    ).toEqual([])
    routes = normal
    const r = await register(),
      afterRegistration = await counts()
    routes = failing()
    expect(
      await call('createBinding', '/workload-bindings', 'POST', {
        dataMode: 'demo',
        fields: bindingFields(r),
      }),
    ).toMatchObject({ status: 500 })
    expect(await counts()).toEqual(afterRegistration)
  })
  it('GET save/revisit/list uses no mutation SQL; duplicate queries and default writer flag fail closed', async () => {
    const queries: string[] = []
    await setup((q) => queries.push(q))
    const r = await register(),
      v = await createBinding(r)
    queries.length = 0
    for (let i = 0; i < 2; i++)
      expect(
        await call(
          'readBinding',
          `/workload-bindings/${v.binding.id}?dataMode=demo`,
          'GET',
          undefined,
          undefined,
          { recordId: v.binding.id },
        ),
      ).toMatchObject({ status: 200 })
    expect(
      await call(
        'list',
        `/project-workloads/${r.projectWorkloadId}/workload-bindings?dataMode=demo&scenarioRevisionId=${r.scenarioRevisionId}`,
        'GET',
        undefined,
        undefined,
        { projectWorkloadId: r.projectWorkloadId },
      ),
    ).toMatchObject({ status: 200 })
    expect(queries.filter((q) => /^\s*(insert|update|delete|truncate)\b/i.test(q))).toEqual([])
    expect(
      await call(
        'readBinding',
        `/workload-bindings/${v.binding.id}?dataMode=demo&dataMode=customer`,
        'GET',
        undefined,
        undefined,
        { recordId: v.binding.id },
      ),
    ).toMatchObject({ status: 400 })
    routes = createWorkloadMappingRoutes({ ...f.deps, capabilities: enterpriseCapabilities() })
    expect(
      await call('createBinding', '/workload-bindings', 'POST', {
        dataMode: 'demo',
        fields: bindingFields(r),
      }),
    ).toMatchObject({ status: 422, body: { code: 'ENGINE_VERSION_UNAVAILABLE' } })
  })
  it('matches actual evidence scope, fixed service target and data type before saving', async () => {
    await setup()
    const r = await register(),
      fields = bindingFields(r),
      before = await counts()
    for (const refs of [
      [
        {
          scope: 'public',
          dataType: 'telemetry',
          revisionId: evidence.refs[0]!.revisionId,
          applicabilityRevisionId: evidence.refs[0]!.applicabilityRevisionId,
        },
      ],
      [{ ...evidence.refs[0]!, dataType: 'organization_invoice' }],
      [evidence.refs[1]!],
      [{ ...evidence.refs[0]!, organizationId: SECOND_ORG_ID }],
      [{ ...evidence.refs[0]!, applicabilityRevisionId: randomUUID() }],
    ]) {
      const result = await call('createBinding', '/workload-bindings', 'POST', {
        dataMode: 'demo',
        fields: { ...fields, evidence: refs },
      })
      expect([400, 404, 422], JSON.stringify(result.body)).toContain(result.status)
      expect(await counts()).toEqual(before)
    }
  })
  it.each([
    { unit: 'person_minute' },
    { populationId: 'different-population' },
    { period: { ...mappingSource.quantity.period, end: '2027-01-01T00:00:00.000Z' } },
  ])(
    'preserves unit/population/period and refuses incompatible typed references %j',
    async (change) => {
      await setup()
      const r = await register({ quantity: { ...mappingSource.quantity, ...change } }),
        before = await counts()
      expect(
        await call('createBinding', '/workload-bindings', 'POST', {
          dataMode: 'demo',
          fields: bindingFields(r),
        }),
      ).toMatchObject({ status: 422 })
      expect(await counts()).toEqual(before)
    },
  )
  it('fixed policy revision forbids allocation drift and preserves first policy through CAS correction', async () => {
    await setup()
    const r = await register(),
      fields = bindingFields(r, true),
      { splitPolicyRevisionId: unused, ...splitFields } = fields
    void unused
    const first = await call('createSplitPolicy', '/workload-split-policies', 'POST', {
      dataMode: 'demo',
      fields: { ...splitFields, reason: '첫 합성 정책' },
    })
    expect(first.status, JSON.stringify(first.body)).toBe(201)
    const policy = first.body as WorkloadSplitView,
      before = await counts()
    expect(
      await call('createBinding', '/workload-bindings', 'POST', {
        dataMode: 'demo',
        fields: {
          ...fields,
          splitPolicyRevisionId: policy.revision.id,
          allocations: fields.allocations.map((a, i) => ({
            ...a,
            quantity: i === 0 ? '50' : '40',
            share: i === 0 ? '0.5' : '0.4',
          })),
        },
      }),
    ).toMatchObject({ status: 422 })
    expect(await counts()).toEqual(before)
    const body = {
      dataMode: 'demo',
      fields: { ...splitFields, reason: '정정 합성 정책' },
      expectedRevisionId: policy.revision.id,
      expectedGeneration: 1,
    }
    expect(
      await call(
        'reviseSplitPolicy',
        `/workload-split-policies/${policy.policy.id}/revisions`,
        'POST',
        body,
        undefined,
        { recordId: policy.policy.id },
      ),
    ).toMatchObject({ status: 201 })
    expect(
      await call(
        'reviseSplitPolicy',
        `/workload-split-policies/${policy.policy.id}/revisions`,
        'POST',
        body,
        undefined,
        { recordId: policy.policy.id },
      ),
    ).toMatchObject({ status: 409 })
    expect(
      await call(
        'readSplitPolicy',
        `/workload-split-policies/${policy.policy.id}?dataMode=demo&revisionId=${policy.revision.id}`,
        'GET',
        undefined,
        undefined,
        { recordId: policy.policy.id },
      ),
    ).toMatchObject({ status: 200, body: { revision: policy.revision } })
  })
  it('scenario head is checked for a new registration but an existing replay keeps its fixed historical proof', async () => {
    await setup()
    const body = { dataMode: 'demo', fields: await fields() },
      key = randomUUID(),
      first = await call('register', '/project-workloads', 'POST', body, key)
    expect(first.status).toBe(201)
    const current = f.saved.revision.input,
      changed = {
        ...current,
        periods: current.periods.map((p, i) => (i === 0 ? { ...p, employees: '101' } : p)),
      }
    const updated = await f.call(
      'D11',
      `/api/scenarios/${f.saved.scenario.id}/revisions`,
      { scenarioId: f.saved.scenario.id },
      'POST',
      { expectedRevisionId: f.saved.revision.id, input: changed },
    )
    expect(updated.status, JSON.stringify(updated.body)).toBe(201)
    expect(
      await call('register', '/project-workloads', 'POST', {
        ...body,
        fields: { ...body.fields, templateWorkloadId: current.workloads[1]!.workloadId },
      }),
    ).toMatchObject({ status: 409, body: { code: 'STALE_REVISION' } })
    expect(await call('register', '/project-workloads', 'POST', body, key)).toMatchObject({
      status: 201,
      body: first.body,
    })
  })

  it('customer-mode synthetic registration/binding keeps assumption labels and cannot claim observed', async () => {
    f = await createWorkloadMappingFixture(undefined, 'customer')
    evidence = await seedWorkloadMappingEvidence(f)
    routes = createWorkloadMappingRoutes(f.deps)
    const registration = await call('register', '/project-workloads', 'POST', {
      dataMode: 'customer',
      fields: await fields(),
    })
    expect(registration.status, JSON.stringify(registration.body)).toBe(201)
    const r = registration.body as WorkloadRegistration,
      result = await call('createBinding', '/workload-bindings', 'POST', {
        dataMode: 'customer',
        fields: bindingFields(r),
      })
    expect(result.status, JSON.stringify(result.body)).toBe(201)
    expect(result.body).toMatchObject({
      quantityBasis: 'declared_assumption',
      syntheticDependency: true,
      revision: { dataMode: 'customer' },
    })
    expect(
      await call('createBinding', '/workload-bindings', 'POST', {
        dataMode: 'customer',
        fields: { ...bindingFields(r), quantityBasis: 'observed' },
      }),
    ).toMatchObject({ status: 400 })
  })
  it('actual fixed evidence reader rejects relabeling organization evidence as public before field projection', async () => {
    await setup()
    const ref = evidence.refs[0]!,
      forged = {
        scope: 'public' as const,
        dataType: ref.dataType,
        revisionId: ref.revisionId,
        applicabilityRevisionId: ref.applicabilityRevisionId,
      }
    await expect(
      f.unitOfWork.readSnapshot((tx) =>
        tx.workloadMappings.validateEvidence(
          f.scope,
          [forged],
          [f.services[0]!.revision.id],
          'read',
        ),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })
  it('equal names in another organization and duplicate service allocations never bind implicitly', async () => {
    await setup()
    const r = await register(),
      foreign = await f.serviceCommands.create(f.context, {
        scope: { ...f.scope, organizationId: SECOND_ORG_ID },
        fields: f.serviceFields,
      }),
      fields = bindingFields(r),
      before = await counts()
    expect(
      await call('createBinding', '/workload-bindings', 'POST', {
        dataMode: 'demo',
        fields: {
          ...fields,
          allocations: [
            {
              ...fields.allocations[0]!,
              serviceId: foreign.service.id,
              serviceRevisionId: foreign.revision.id,
            },
          ],
        },
      }),
    ).toMatchObject({ status: 404 })
    expect(
      await call('createBinding', '/workload-bindings', 'POST', {
        dataMode: 'demo',
        fields: {
          ...fields,
          allocations: [
            { ...fields.allocations[0]!, quantity: '50', share: '0.5' },
            { ...fields.allocations[0]!, quantity: '50', share: '0.5' },
          ],
          splitPolicyRevisionId: randomUUID(),
        },
      }),
    ).toMatchObject({ status: 422 })
    expect(await counts()).toEqual(before)
  })
  it('audit failure during typed split save rolls back policy identity/revision/allocations and audit', async () => {
    await setup()
    const r = await register(),
      before = await counts(),
      { splitPolicyRevisionId: unused, ...fields } = bindingFields(r, true)
    void unused
    routes = createWorkloadMappingRoutes({
      ...f.deps,
      audit: async (ctx, c, tx) => {
        await recordWorkloadMappingAudit(ctx, c, tx)
        throw new Error('합성 분할 감사 실패')
      },
    })
    const key = randomUUID()
    expect(
      await call(
        'createSplitPolicy',
        '/workload-split-policies',
        'POST',
        { dataMode: 'demo', fields: { ...fields, reason: '합성 감사 rollback' } },
        key,
      ),
    ).toMatchObject({ status: 500 })
    expect(await counts()).toEqual(before)
    expect(
      (await f.database.client.query('select * from idempotency_keys where key=$1', [key])).rows,
    ).toEqual([])
  })
})
