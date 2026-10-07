import type { OperatingEventInput } from '@/application/enterprise/use-cases/enterprise-operations'
import { seedOperatingSources } from '../../../support/enterprise-operations-sources'
import { fixedEvidenceRevision } from '../../../support/enterprise-evidence'
import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { createEnterpriseOperationsRoutes } from '@/infrastructure/http/routes/enterprise-operations-api'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { createOperatingFixture } from '../../../support/enterprise-operations'
import { operatingPeriod } from '../../../support/enterprise-operations-fixtures'
import { callRoute } from '../../../support/http'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../../support/platform-db'
interface View {
  identity: { id: string; generation: number }
  revision: { id: string }
  summary: Record<string, unknown>
}
const path = `/api/organizations/${ORG_ID}/enterprise/operating-models`
describe('운영 HTTP → 동일 transaction PGlite', () => {
  let f: Awaited<ReturnType<typeof createOperatingFixture>>,
    r: ReturnType<typeof createEnterpriseOperationsRoutes>
  afterEach(async () => {
    await f?.database.close()
  })
  const setup = async (input: Parameters<typeof createOperatingFixture>[0] = {}) => {
    f = await createOperatingFixture(input)
    r = createEnterpriseOperationsRoutes(f.deps)
  }
  const create = async (fields: unknown = f.fields, key?: string) =>
    callRoute(r.modelCreate, f.request(path, 'POST', { dataMode: 'demo', fields }, key), {
      organizationId: ORG_ID,
    })
  const read = async (v: View, query = 'dataMode=demo') =>
    callRoute(r.modelRead, f.request(`${path}/${v.identity.id}?${query}`), {
      organizationId: ORG_ID,
      recordId: v.identity.id,
    })
  it('서버 ID·160000 기준·70%154800·60%164800·64.8%160000과 과거 개정을 유지한다', async () => {
    await setup()
    const first = await create()
    expect(first.status).toBe(201)
    const v = first.body as View
    expect(v.summary).toMatchObject({
      time: { baselineMinutes: '160000', alternativeMinutes: '154800', netMinutes: '5200' },
      claimBasis: 'assumption',
      financialBreakEven: { status: 'not_evaluated' },
    })
    expect(await read(v)).toMatchObject({ status: 200, body: first.body })
    let head = v
    for (const [acceptedFraction, minutes] of [
      ['0.6', '164800'],
      ['0.648', '160000'],
    ]) {
      const response = await callRoute(
        r.modelRevise,
        f.request(`${path}/${v.identity.id}/revisions`, 'POST', {
          dataMode: 'demo',
          expectedRevisionId: head.revision.id,
          expectedGeneration: head.identity.generation,
          fields: { ...f.fields, assisted: { ...f.fields.assisted, acceptedFraction } },
        }),
        { organizationId: ORG_ID, recordId: v.identity.id },
      )
      expect(response).toMatchObject({
        status: 201,
        body: { summary: { time: { alternativeMinutes: minutes } } },
      })
      head = response.body as View
    }
    expect(await read(v, `dataMode=demo&revisionId=${v.revision.id}`)).toMatchObject({
      status: 200,
      body: {
        revision: { id: v.revision.id },
        summary: { time: { alternativeMinutes: '154800' } },
      },
    })
    const audit = await f.database.client.query<{
      action: string
      before_revision_id: string | null
    }>('select action,before_revision_id from audit_events where target_id=$1 order by id', [
      v.identity.id,
    ])
    expect(audit.rows).toHaveLength(3)
    expect(audit.rows[0]?.before_revision_id).toBeNull()
  })
  it('두 탭의 같은 generation 수정은 하나만 반영되고 낡은 탭은 409다', async () => {
    await setup()
    const v = (await create()).body as View,
      body = {
        dataMode: 'demo',
        expectedRevisionId: v.revision.id,
        expectedGeneration: 1,
        fields: { ...f.fields, name: '수정' },
      }
    const send = () =>
      callRoute(r.modelRevise, f.request(`${path}/${v.identity.id}/revisions`, 'POST', body), {
        organizationId: ORG_ID,
        recordId: v.identity.id,
      })
    expect(await send()).toMatchObject({ status: 201 })
    expect(await send()).toMatchObject({ status: 409, body: { code: 'STALE_REVISION' } })
    expect(
      (await f.database.client.query('select id from enterprise_operating_revisions')).rows,
    ).toHaveLength(2)
  })
  it('반복 클릭·재전송은 하나만 저장하고 현재 역할이 회수되면 replay를 거부한다', async () => {
    await setup()
    const key = randomUUID(),
      first = await create(f.fields, key)
    expect(first.status).toBe(201)
    expect(await create(f.fields, key)).toMatchObject({ status: first.status, body: first.body })
    await f.database.client.query(
      "update memberships set roles=array['viewer']::text[] where user_id=$1 and organization_id=$2",
      [USER_ID, ORG_ID],
    )
    expect(await create(f.fields, key)).toMatchObject({ status: 403 })
    expect(
      (await f.database.client.query('select id from enterprise_operating_records')).rows,
    ).toHaveLength(1)
  })
  it('GET·재방문·목록은 mutation SQL을 실행하지 않는다', async () => {
    const queries: string[] = []
    await setup({ onQuery: (q) => queries.push(q) })
    const v = (await create()).body as View
    queries.length = 0
    expect(await read(v)).toMatchObject({ status: 200 })
    expect(await read(v)).toMatchObject({ status: 200 })
    expect(
      await callRoute(
        r.list,
        f.request(
          `/api/organizations/${ORG_ID}/enterprise/services/${f.service.service.id}/operations?dataMode=demo`,
        ),
        { organizationId: ORG_ID, serviceId: f.service.service.id },
      ),
    ).toMatchObject({ status: 200 })
    expect(queries.filter((q) => /\b(insert|update|delete|truncate)\b/i.test(q))).toEqual([])
  })
  it('actor·hash·scope 위조는400, 실행 순환·복제 용량·무한 재시도는422이며 저장하지 않는다', async () => {
    await setup()
    for (const forged of [
      { ...f.fields, payloadHash: 'a'.repeat(64) },
      { ...f.fields, createdBy: randomUUID() },
      {
        ...f.fields,
        model: { ...f.fields.model, scope: { organizationId: SECOND_ORG_ID, dataMode: 'demo' } },
      },
    ])
      expect(await create(forged)).toMatchObject({ status: 400 })
    const bad = [
      {
        ...f.fields,
        model: {
          ...f.fields.model,
          steps: [{ ...f.fields.model.steps[0]!, predecessorStepIds: ['review'] }],
        },
      },
      {
        ...f.fields,
        model: {
          ...f.fields.model,
          capacities: [
            ...f.fields.model.capacities,
            { ...f.fields.model.capacities[0]!, id: 'duplicate' },
          ],
        },
      },
      {
        ...f.fields,
        assisted: {
          ...f.fields.assisted,
          retryPolicy: { id: 'retry', maxAdditionalAttempts: 101, retryFraction: '0.1' },
        },
      },
    ]
    for (const fields of bad) expect(await create(fields)).toMatchObject({ status: 422 })
    expect(
      (await f.database.client.query('select id from enterprise_operating_records')).rows,
    ).toHaveLength(0)
  })
  it('비활성 writer와 외부 Origin은 쓰기를 허용하지 않는다', async () => {
    await setup()
    const disabled = createEnterpriseOperationsRoutes({
      ...f.deps,
      capabilities: enterpriseCapabilities(),
    })
    expect(
      await callRoute(
        disabled.modelCreate,
        f.request(path, 'POST', { dataMode: 'demo', fields: f.fields }),
        { organizationId: ORG_ID },
      ),
    ).toMatchObject({ status: 422, body: { code: 'ENGINE_VERSION_UNAVAILABLE' } })
    const req = f.request(path, 'POST', { dataMode: 'demo', fields: f.fields })
    req.headers.set('Origin', 'https://evil.test')
    expect(await callRoute(r.modelCreate, req, { organizationId: ORG_ID })).toMatchObject({
      status: 403,
    })
  })
  it('감사 append 후 실패해도 identity·개정·감사·멱등 성공 모두 rollback한다', async () => {
    await setup({ auditFails: true })
    const key = randomUUID()
    expect(await create(f.fields, key)).toMatchObject({ status: 500 })
    expect(
      (await f.database.client.query('select id from enterprise_operating_records')).rows,
    ).toHaveLength(0)
    expect(
      (await f.database.client.query('select id from enterprise_operating_revisions')).rows,
    ).toHaveLength(0)
    expect(
      (
        await f.database.client.query(
          "select id from audit_events where action='enterprise.operating_model_revised'",
        )
      ).rows,
    ).toHaveLength(0)
    expect(
      (
        await f.database.client.query(
          "select key from idempotency_keys where key=$1 and status='completed' and response_status<400",
          [key],
        )
      ).rows,
    ).toHaveLength(0)
  })
  it('잘못된 고정 참조422 뒤 orphan identity를 남기지 않는다', async () => {
    await setup()
    expect(await create({ ...f.fields, laborDatasetRevisionId: randomUUID() })).toMatchObject({
      status: 422,
    })
    expect(
      (await f.database.client.query('select id from enterprise_operating_records')).rows,
    ).toHaveLength(0)
  })
  it('mode·다른 조직·중복 query로 자료를 읽을 수 없다', async () => {
    await setup()
    const v = (await create()).body as View
    expect(await read(v, 'dataMode=customer')).toMatchObject({ status: 404 })
    expect(await read(v, 'dataMode=demo&dataMode=demo')).toMatchObject({ status: 400 })
    expect(
      await callRoute(r.modelRead, f.request(`${path}/${v.identity.id}?dataMode=demo`), {
        organizationId: SECOND_ORG_ID,
        recordId: v.identity.id,
      }),
    ).toMatchObject({ status: 404 })
  })
  it.each(['rejected', 'queued', 'alternative'] as const)(
    '수요 한도를 저장하면 %s 분류의 수량을 보존하며 실제 적용으로 기록하지 않는다',
    async (overflowDisposition) => {
      await setup()
      const v = (await create()).body as View,
        fields = {
          name: '고정 수요 정책',
          evidenceRefs: [],
          operatingRevisionId: v.revision.id,
          policy: {
            period: operatingPeriod,
            populationId: 'monthly-inquiries',
            unit: 'item',
            limit: '15000',
            overflowDisposition,
            alternativeQuality: overflowDisposition === 'alternative' ? 'different' : null,
          },
        }
      const response = await callRoute(
        r.demandCreate,
        f.request(`/api/organizations/${ORG_ID}/enterprise/demand-policies`, 'POST', {
          dataMode: 'demo',
          fields,
        }),
        { organizationId: ORG_ID },
      )
      expect(response).toMatchObject({
        status: 201,
        body: {
          revision: { operationallyApplied: false },
          summary: {
            requested: '20000',
            served: '15000',
            [overflowDisposition === 'alternative' ? 'alternative' : overflowDisposition]: '5000',
            operationallyApplied: false,
          },
        },
      })
    },
  )
  it('수요 정책의 수정·재방문·과거 개정은 원량과 고정 부모를 보존한다', async () => {
    await setup()
    const model = (await create()).body as View
    const fields = {
      name: '수요 정정',
      evidenceRefs: [],
      operatingRevisionId: model.revision.id,
      policy: {
        period: operatingPeriod,
        populationId: 'monthly-inquiries',
        unit: 'item',
        limit: '15000',
        overflowDisposition: 'queued',
        alternativeQuality: null,
      },
    }
    const demandPath = `/api/organizations/${ORG_ID}/enterprise/demand-policies`
    const saved = await callRoute(
      r.demandCreate,
      f.request(demandPath, 'POST', { dataMode: 'demo', fields }),
      { organizationId: ORG_ID },
    )
    expect(saved.status).toBe(201)
    const first = saved.body as View
    const revised = await callRoute(
      r.demandRevise,
      f.request(`${demandPath}/${first.identity.id}/revisions`, 'POST', {
        dataMode: 'demo',
        expectedRevisionId: first.revision.id,
        expectedGeneration: 1,
        fields: { ...fields, policy: { ...fields.policy, limit: '12000' } },
      }),
      { organizationId: ORG_ID, recordId: first.identity.id },
    )
    expect(revised).toMatchObject({
      status: 201,
      body: {
        revision: { operatingRevisionId: model.revision.id },
        summary: {
          requested: '20000',
          served: '12000',
          queued: '8000',
          operationallyApplied: false,
        },
      },
    })
    const historical = await callRoute(
      r.demandRead,
      f.request(`${demandPath}/${first.identity.id}?dataMode=demo&revisionId=${first.revision.id}`),
      { organizationId: ORG_ID, recordId: first.identity.id },
    )
    expect(historical).toMatchObject({
      status: 200,
      body: {
        revision: { id: first.revision.id, operatingRevisionId: model.revision.id },
        summary: { served: '15000', queued: '5000' },
      },
    })
  })
  it('재투입 계획은 계산 절감분만 예약하고 계획별 중복·위조 source를 거부한다', async () => {
    await setup()
    const v = (await create()).body as View
    const send = (minutes: string, capacityId = 'operator-capacity') =>
      callRoute(
        r.redeploymentCreate,
        f.request(`/api/organizations/${ORG_ID}/enterprise/redeployment-plans`, 'POST', {
          dataMode: 'demo',
          fields: {
            name: '재투입 계획',
            evidenceRefs: [],
            operatingRevisionId: v.revision.id,
            sources: [{ capacityId, minutes }],
          },
        }),
        { organizationId: ORG_ID },
      )
    expect(await send('5300')).toMatchObject({ status: 422 })
    expect(await send('100', 'fake')).toMatchObject({ status: 422 })
    const plan = await send('5200')
    expect(plan.status).toBe(201)
    expect(await send('1')).toMatchObject({ status: 422 })
    const p = plan.body as View
    const event = {
      capacitySourceId: 'monthly-operator',
      targetServiceId: f.service.service.id,
      targetServiceRevisionId: f.service.revision.id,
      roleId: 'operator',
      minutes: '5000',
      stage: 'planned',
      previousEventId: null,
      evidenceRef: null,
      execution: null,
      laborDatasetRevisionId: null,
      claimBasis: 'planned',
    }
    const response = await callRoute(
      r.eventAppend,
      f.request(
        `/api/organizations/${ORG_ID}/enterprise/redeployment-plans/${p.identity.id}/events`,
        'POST',
        { dataMode: 'demo', expectedRevisionId: p.revision.id, expectedGeneration: 1, event },
      ),
      { organizationId: ORG_ID, recordId: p.identity.id },
    )
    expect(response).toMatchObject({
      status: 201,
      body: {
        summary: {
          stageMinutes: { planned: '5000', executed: '0', observed: '0' },
          actualResultStatus: 'not_observed',
        },
      },
    })
    const next = response.body as View
    expect(
      await callRoute(
        r.eventAppend,
        f.request(
          `/api/organizations/${ORG_ID}/enterprise/redeployment-plans/${p.identity.id}/events`,
          'POST',
          {
            dataMode: 'demo',
            expectedRevisionId: next.revision.id,
            expectedGeneration: 2,
            event: { ...event, stage: 'observed', claimBasis: 'actual' },
          },
        ),
        { organizationId: ORG_ID, recordId: p.identity.id },
      ),
    ).toMatchObject({ status: 422 })
  })
  it('확정 합성 공수·고정 근거·분류된 계산 run으로 네 단계를 별도 저장하고 실제 결과로 승격하지 않는다', async () => {
    await setup()
    const sources = await seedOperatingSources(f)
    const model = (
      await create({
        ...f.fields,
        laborDatasetRevisionId: sources.dataset.id,
        evidenceRefs: [sources.ref],
      })
    ).body as View
    const response = await callRoute(
      r.redeploymentCreate,
      f.request(`/api/organizations/${ORG_ID}/enterprise/redeployment-plans`, 'POST', {
        dataMode: 'demo',
        fields: {
          name: '합성 단계 계획',
          evidenceRefs: [],
          operatingRevisionId: model.revision.id,
          sources: [{ capacityId: 'operator-capacity', minutes: '5200' }],
        },
      }),
      { organizationId: ORG_ID },
    )
    expect(response.status).toBe(201)
    let head = response.body as View,
      previousEventId: string | null = null
    for (const stage of ['planned', 'assignment_confirmed', 'executed', 'observed'] as const) {
      const event: OperatingEventInput['event'] = {
        capacitySourceId: 'monthly-operator',
        targetServiceId: f.service.service.id,
        targetServiceRevisionId: f.service.revision.id,
        roleId: 'operator',
        minutes: '5000',
        stage,
        previousEventId,
        evidenceRef: stage === 'planned' ? null : sources.ref,
        execution: stage === 'executed' || stage === 'observed' ? sources.execution : null,
        laborDatasetRevisionId: stage === 'observed' ? sources.dataset.id : null,
        claimBasis: stage === 'planned' ? 'planned' : 'synthetic',
      }
      const body = {
          dataMode: 'demo',
          expectedRevisionId: head.revision.id,
          expectedGeneration: head.identity.generation,
          event,
        },
        key = randomUUID()
      const send = () =>
        callRoute(
          r.eventAppend,
          f.request(
            `/api/organizations/${ORG_ID}/enterprise/redeployment-plans/${head.identity.id}/events`,
            'POST',
            body,
            key,
          ),
          { organizationId: ORG_ID, recordId: head.identity.id },
        )
      if (stage === 'planned' || stage === 'executed') {
        const invalidEvents: OperatingEventInput['event'][] =
          stage === 'planned'
            ? [
                {
                  ...event,
                  stage: 'executed',
                  evidenceRef: sources.ref,
                  execution: sources.execution,
                  claimBasis: 'synthetic',
                },
              ]
            : [
                { ...event, execution: null },
                {
                  ...event,
                  execution: { ...sources.execution, classificationBindingRevisionIds: [] },
                },
                { ...event, execution: { ...sources.execution, resultHash: 'f'.repeat(64) } },
                { ...event, targetServiceRevisionId: randomUUID() },
              ]
        for (const [index, invalid] of invalidEvents.entries())
          expect(
            await callRoute(
              r.eventAppend,
              f.request(
                `/api/organizations/${ORG_ID}/enterprise/redeployment-plans/${head.identity.id}/events`,
                'POST',
                { ...body, event: invalid },
              ),
              { organizationId: ORG_ID, recordId: head.identity.id },
            ),
          ).toMatchObject(
            stage === 'executed' && (index === 1 || index === 2)
              ? {
                  status: index === 1 ? 409 : 500,
                  body: { code: index === 1 ? 'VALIDATION_REQUIRED' : 'INTEGRITY_VIOLATION' },
                }
              : { status: 422 },
          )
        expect(
          (await f.database.client.query('select id from enterprise_redeployment_events')).rows,
        ).toHaveLength(stage === 'planned' ? 0 : 2)
      }
      const saved = await send()
      expect(saved.status).toBe(201)
      expect(await send()).toMatchObject({ status: 201, body: saved.body })
      head = saved.body as View
      const revision = (saved.body as { revision: { plan: { events: { id: string }[] } } }).revision
      previousEventId = revision.plan.events.at(-1)!.id
    }
    expect(head.summary).toMatchObject({
      stageMinutes: {
        planned: '5000',
        assignment_confirmed: '5000',
        executed: '5000',
        observed: '5000',
      },
      actualResultStatus: 'not_observed',
    })
    expect(
      (await f.database.client.query('select id from enterprise_redeployment_events')).rows,
    ).toHaveLength(4)
    expect(
      (
        await f.database.client.query(
          "select id from audit_events where action='enterprise.redeployment_event_recorded'",
        )
      ).rows,
    ).toHaveLength(4)
    expect(
      await callRoute(
        r.redeploymentRead,
        f.request(
          `/api/organizations/${ORG_ID}/enterprise/redeployment-plans/${head.identity.id}?dataMode=demo`,
        ),
        { organizationId: ORG_ID, recordId: head.identity.id },
      ),
    ).toMatchObject({ status: 200, body: { summary: head.summary } })
    await expect(
      f.database.client.query('update enterprise_redeployment_events set minutes=minutes+1'),
    ).rejects.toThrow(/immutable/i)
    await expect(
      f.database.client.exec('truncate enterprise_redeployment_events cascade'),
    ).rejects.toThrow(/immutable/i)
    const forged = {
      dataMode: 'demo',
      expectedRevisionId: head.revision.id,
      expectedGeneration: head.identity.generation,
      event: {
        capacitySourceId: 'monthly-operator',
        targetServiceId: f.service.service.id,
        targetServiceRevisionId: f.service.revision.id,
        roleId: 'operator',
        minutes: '5000',
        stage: 'observed',
        previousEventId,
        evidenceRef: sources.ref,
        execution: sources.execution,
        laborDatasetRevisionId: sources.dataset.id,
        claimBasis: 'actual',
      },
    }
    expect(
      await callRoute(
        r.eventAppend,
        f.request(
          `/api/organizations/${ORG_ID}/enterprise/redeployment-plans/${head.identity.id}/events`,
          'POST',
          forged,
        ),
        { organizationId: ORG_ID, recordId: head.identity.id },
      ),
    ).toMatchObject({ status: 422 })
  })
  it('저장 뒤 process 권리를 회수해도 과거 고정 read는 유지하고 새 계산과 저장은 거부한다', async () => {
    await setup()
    const source = await seedOperatingSources(f),
      money = { amount: '1', currency: 'KRW' },
      fields = {
        ...f.fields,
        laborDatasetRevisionId: source.dataset.id,
        evidenceRefs: [source.ref],
        pricing: {
          inputPricePerMillion: money,
          outputPricePerMillion: money,
          humanPricePerMinute: money,
          additionalCost: money,
        },
      }
    const saved = await create(fields)
    expect(saved.status).toBe(201)
    const v = saved.body as View
    await f.unitOfWork.writeSnapshot((tx) =>
      tx.evidence.saveRightsRevision(
        { scope: 'organization', ...f.scope },
        {
          revision: fixedEvidenceRevision({
            ...source.rights,
            id: randomUUID(),
            revisionNo: 2,
            parentRevisionId: source.rights.id,
            permissions: { ...source.rights.permissions, process: 'denied' },
          }),
          expectedRevisionId: source.rights.id,
          expectedGeneration: 1,
        },
      ),
    )
    expect(await read(v)).toMatchObject({ status: 200 })
    expect(await create(fields)).toMatchObject({
      status: 422,
      body: { code: 'VALIDATION_BLOCKED' },
    })
    expect(
      await callRoute(
        r.sensitivity,
        f.request(path + '/sensitivity', 'POST', {
          dataMode: 'demo',
          revisionIds: [v.revision.id],
          baselineRevisionId: v.revision.id,
          scenarios: [
            {
              id: 'same',
              demand: f.fields.assisted.demand,
              exchangeRate: '1',
              sourceCurrency: 'KRW',
              reportCurrency: 'KRW',
            },
          ],
        }),
        { organizationId: ORG_ID },
      ),
    ).toMatchObject({ status: 422, body: { code: 'VALIDATION_BLOCKED' } })
  })
  it('공통 수요·환율 시나리오마다 C(q)를 재계산하고 조건부 범위만 반환한다', async () => {
    const queries: string[] = []
    await setup({ onQuery: (q) => queries.push(q) })
    const money = { amount: '1', currency: 'USD' },
      pricing = {
        inputPricePerMillion: money,
        outputPricePerMillion: money,
        humanPricePerMinute: money,
        additionalCost: money,
      }
    const a = (await create({ ...f.fields, pricing })).body as View,
      b = (
        await create({
          ...f.fields,
          pricing,
          assisted: { ...f.fields.assisted, acceptedFraction: '0.6' },
        })
      ).body as View
    queries.length = 0
    const response = await callRoute(
      r.sensitivity,
      f.request(path + '/sensitivity', 'POST', {
        dataMode: 'demo',
        revisionIds: [a.revision.id, b.revision.id],
        baselineRevisionId: a.revision.id,
        scenarios: [
          {
            id: 'base',
            demand: f.fields.assisted.demand,
            exchangeRate: '1000',
            sourceCurrency: 'USD',
            reportCurrency: 'KRW',
          },
          {
            id: 'half',
            demand: { ...f.fields.assisted.demand, value: '10000' },
            exchangeRate: '1200',
            sourceCurrency: 'USD',
            reportCurrency: 'KRW',
          },
        ],
      }),
      { organizationId: ORG_ID },
    )
    expect(response).toMatchObject({
      status: 200,
      body: { interpretation: 'scenario_range', claimBasis: 'conditional_cost' },
    })
    const body = response.body as {
      scenarios: {
        alternatives: {
          operating: { alternativeMinutes: string }
          differenceFromBaseline: { amount: string }
        }[]
      }[]
      differenceRanges: { minimum: { amount: string }; maximum: { amount: string } }[]
    }
    expect(body.scenarios[0]!.alternatives.map((v) => v.operating.alternativeMinutes)).toEqual([
      '154800',
      '164800',
    ])
    expect(body.scenarios[1]!.alternatives.map((v) => v.operating.alternativeMinutes)).toEqual([
      '79800',
      '84800',
    ])
    expect(body.differenceRanges[0]).toMatchObject({
      minimum: { amount: '6000000' },
      maximum: { amount: '10000000' },
    })
    expect(queries.filter((q) => /\b(insert|update|delete|truncate)\b/i.test(q))).toEqual([])
  })
  it('동시에 같은 절감분을 모두 예약하는 두 계획은 하나만 저장한다', async () => {
    await setup()
    const model = (await create()).body as View
    const body = {
      dataMode: 'demo',
      fields: {
        name: '동시 예약',
        evidenceRefs: [],
        operatingRevisionId: model.revision.id,
        sources: [{ capacityId: 'operator-capacity', minutes: '5200' }],
      },
    }
    const send = () =>
      callRoute(
        r.redeploymentCreate,
        f.request(`/api/organizations/${ORG_ID}/enterprise/redeployment-plans`, 'POST', body),
        { organizationId: ORG_ID },
      )
    const results = await Promise.all([send(), send()])
    expect(results.filter((r) => r.status === 201)).toHaveLength(1)
    expect(
      results.filter((r) => r.status === 422 || r.status === 409 || r.status === 503),
    ).toHaveLength(1)
    expect(
      (
        await f.database.client.query(
          "select id from enterprise_operating_records where kind='redeployment_plan'",
        )
      ).rows,
    ).toHaveLength(1)
  })
})
