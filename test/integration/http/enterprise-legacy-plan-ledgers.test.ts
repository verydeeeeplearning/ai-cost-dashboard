import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { WorkloadMappings } from '@/application/enterprise/use-cases/workload-mappings'
import {
  createLegacyPlanLedgerRoutes,
  type LegacyPlanLedgerApiDependencies,
} from '@/infrastructure/http/routes/enterprise-legacy-plan-ledgers-api'
import { createEnterpriseTcaRoutes } from '@/infrastructure/http/routes/enterprise-tca-api'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import { TCA_CATEGORIES } from '@/domain/tca/cost-boundary-revision'
import { createWorkloadMappingFixture } from '../../support/enterprise-workload-mapping'
import { mappingSource } from '../../support/workload-mapping-fixtures'
import { SECOND_ORG_ID, USER_ID } from '../../support/platform-db'
let f: Awaited<ReturnType<typeof createWorkloadMappingFixture>>
let deps: LegacyPlanLedgerApiDependencies
let routes: ReturnType<typeof createLegacyPlanLedgerRoutes>
let body: Parameters<
  ReturnType<typeof createLegacyPlanLedgerRoutes>['legacyPlanPreview']
>[0] extends Request
  ? Record<string, unknown>
  : never
const now = '2026-10-08T00:00:00.000Z'
beforeEach(async () => {
  f = await createWorkloadMappingFixture()
  const source = await f.unitOfWork.readSnapshot((tx) =>
    tx.workloadMappings.readScenarioSource(f.scope, {
      projectId: f.project.id,
      scenarioRevisionId: f.saved.revision.id,
    }),
  )
  const mappings = new WorkloadMappings(f.deps)
  for (const templateWorkloadId of source!.templateWorkloadIds)
    await mappings.register(f.context, {
      scope: f.scope,
      fields: {
        projectId: f.project.id,
        scenarioRevisionId: f.saved.revision.id,
        expectedScenarioHeadRevisionId: source!.scenarioHeadRevisionId!,
        expectedInputHash: source!.inputHash,
        templateWorkloadId,
        quantity: mappingSource.quantity,
        assumptionReason: 'Synthetic original planning registration',
      },
    })
  const uow = new DrizzleEnterpriseUnitOfWork(f.database.db)
  const fixed = await uow.readSnapshot((tx) =>
    tx.legacyPlanReplay!.read(f.scope, f.saved.run.id, 'selected', USER_ID),
  )
  const periods = fixed!.replay.nativePeriods.map((p) => ({
    periodId: p.periodId,
    nativeMonths: p.months,
    servicePeriod: { start: '2026-01-01T00:00:00Z', end: '2027-01-01T00:00:00Z', timeZone: 'UTC' },
    cashDate: null,
    mappingPolicy: 'explicit_assumption' as const,
    mappingReason: 'Synthetic fixed calendar mapping',
  }))
  const raw: CostBoundaryRevision = {
    ...f.scope,
    id: randomUUID(),
    entityId: randomUUID(),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: now,
    createdBy: USER_ID,
    target: {
      type: 'project',
      projectId: f.project.id,
      workloadIds: fixed!.source.classifications.map((c) => c.projectWorkloadId),
    },
    period: periods[0]!.servicePeriod,
    reportingCurrency: fixed!.replay.calculationCurrency,
    recognitionBasis: 'period_cost',
    taxonomyVersion: 'tca-taxonomy/1',
    taxPolicy: 'reported',
    fxPolicyRevisionId: null,
    allocationPolicyRevisionId: null,
    categoryScope: TCA_CATEGORIES.map((categoryId) => ({
      categoryId,
      status: 'included',
      reason: null,
      ownerRole: 'plan_owner',
    })),
    expectedInputs: [],
  }
  const boundary = { ...raw, payloadHash: computeTcaRevisionHash(raw) }
  await uow.writeSnapshot((tx) => tx.costLedgers.insertBoundaryRevision(boundary))
  const config = parsePlatformConfig({
    DATABASE_URL: 'postgresql://postgres@localhost:5433/postgres?sslmode=disable',
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
    CLERK_SECRET_KEY: 'sk_test_fixture',
  })
  if (!config.ok) throw new Error('fixture config')
  deps = {
    config: config.config,
    requestId: randomUUID,
    now: () => 0,
    requestNow: () => new Date(now),
    log: () => {},
    currentActor: { current: async () => f.context.actor },
    unitOfWork: uow,
    currentAccess: new DrizzleEnterpriseCurrentAccessReader(f.database.db),
    hasher: f.deps.hasher,
    ids: { next: randomUUID },
    capabilities: enterpriseCapabilities({ tca: true }),
    idempotency: {
      unitOfWork: uow,
      store: new DrizzleIdempotencyStore(f.database.db),
      hasher: f.deps.hasher,
    },
  }
  routes = createLegacyPlanLedgerRoutes(deps)
  body = {
    dataMode: 'demo',
    sourceRunId: f.saved.run.id,
    selection: 'selected',
    boundaryRevisionId: boundary.id,
    periods,
    periodIds: [periods[0]!.periodId],
  }
}, 60000)
afterEach(async () => f?.database.close())
const path = () => `/api/organizations/${f.scope.organizationId}/enterprise`
async function post(
  kind: 'legacyPlanPreview' | 'legacyPlanCreate',
  value: unknown,
  key = randomUUID(),
) {
  return routes[kind](
    new Request(
      'http://localhost' +
        path() +
        '/legacy-plan-ledgers' +
        (kind === 'legacyPlanPreview' ? '/preview' : ''),
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer fixture-token',
          origin: 'http://localhost',
          'idempotency-key': key,
        },
        body: JSON.stringify(value),
      },
    ),
    { params: Promise.resolve({ organizationId: f.scope.organizationId }) },
  )
}
async function counts() {
  return (
    await f.database.client.query(
      `select (select count(*)::int from tca_legacy_plan_projections) as proofs,(select count(*)::int from tca_cost_line_revisions) as lines,(select count(*)::int from tca_ledger_revisions) as revisions,(select count(*)::int from audit_events) as audits,(select count(*)::int from idempotency_keys where response_status<400 and route like '%/enterprise/legacy-plan-ledgers%') as success_keys,(select count(*)::int from idempotency_keys where status='in_progress' and route like '%/enterprise/legacy-plan-ledgers%') as pending_keys`,
    )
  ).rows
}
async function preview() {
  const r = await post('legacyPlanPreview', body)
  expect(r.status, await r.clone().text()).toBe(200)
  return r.json()
}
describe('server fixed legacy source producer HTTP', () => {
  it('preview is read-only and stable; create/replay/read then explicit TC freeze preserve original run', async () => {
    const old = (
      await f.database.client.query(
        'select input::text,input_hash from scenario_revisions where id=$1',
        [f.saved.revision.id],
      )
    ).rows
    const before = await counts(),
      a = await preview(),
      b = await preview()
    expect(a.previewFingerprint).toBe(b.previewFingerprint)
    expect(await counts()).toEqual(before)
    const key = randomUUID(),
      saved = await post(
        'legacyPlanCreate',
        { ...body, previewFingerprint: a.previewFingerprint },
        key,
      )
    expect(saved.status, await saved.clone().text()).toBe(201)
    const record = await saved.json(),
      after = await counts()
    expect(record.generation).toBe(1)
    expect(record.revision.lines).toHaveLength(a.lines.length)
    const replay = await post(
      'legacyPlanCreate',
      { ...body, previewFingerprint: a.previewFingerprint },
      key,
    )
    expect(replay.status).toBe(201)
    expect(await replay.json()).toEqual(record)
    expect(await counts()).toEqual(after)
    const read = await routes.legacyPlanRead(
      new Request(
        'http://localhost' +
          path() +
          '/legacy-plan-projections/' +
          record.projection.id +
          '?dataMode=demo',
      ),
      {
        params: Promise.resolve({
          organizationId: f.scope.organizationId,
          projectionId: record.projection.id,
        }),
      },
    )
    expect(read.status).toBe(200)
    expect(await read.json()).toEqual(record.projection)
    const tc = createEnterpriseTcaRoutes(deps),
      parameters = { params: Promise.resolve({ organizationId: f.scope.organizationId }) },
      req = (v: unknown) =>
        new Request('http://localhost' + path() + '/tca-evaluations/preview', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: 'Bearer fixture-token',
            origin: 'http://localhost',
            'idempotency-key': randomUUID(),
          },
          body: JSON.stringify(v),
        })
    const evaluated = await tc.tcaPreview(req({ scenario: record.scenario }), parameters)
    expect(evaluated.status, await evaluated.clone().text()).toBe(200)
    const document = await evaluated.json()
    const frozen = await tc.tcaFreeze(
      req({ scenario: record.scenario, previewFingerprint: document.fingerprint }),
      parameters,
    )
    expect(frozen.status, await frozen.clone().text()).toBe(201)
    expect(
      (
        await f.database.client.query(
          'select input::text,input_hash from scenario_revisions where id=$1',
          [f.saved.revision.id],
        )
      ).rows,
    ).toEqual(old)
  })
  it('stale/forged fields and mode/organization/archival are rejected without partial ledger writes', async () => {
    const a = await preview(),
      before = await counts()
    expect(
      (await post('legacyPlanCreate', { ...body, previewFingerprint: '0'.repeat(64) })).status,
    ).toBe(409)
    expect(await counts()).toEqual(before)
    expect(
      (
        await post('legacyPlanCreate', {
          ...body,
          previewFingerprint: a.previewFingerprint,
          amount: 1,
        })
      ).status,
    ).toBe(400)
    expect(
      (
        await post('legacyPlanCreate', {
          ...body,
          dataMode: 'customer',
          previewFingerprint: a.previewFingerprint,
        })
      ).status,
    ).toBe(422)
    const response = await routes.legacyPlanPreview(
      new Request(
        'http://localhost/api/organizations/' +
          SECOND_ORG_ID +
          '/enterprise/legacy-plan-ledgers/preview',
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: 'Bearer fixture-token',
            origin: 'http://localhost',
          },
          body: JSON.stringify(body),
        },
      ),
      { params: Promise.resolve({ organizationId: SECOND_ORG_ID }) },
    )
    expect(response.status).toBe(404)
    await f.database.client.query(
      "update projects set status='archived',archived_by=$2,archived_at=$3 where id=$1",
      [f.project.id, USER_ID, now],
    )
    expect(
      (await post('legacyPlanCreate', { ...body, previewFingerprint: a.previewFingerprint }))
        .status,
    ).toBe(422)
    expect(await counts()).toEqual(before)
  })
  it('registered audit failure rolls back proof children, lines, ledger and success key', async () => {
    const a = await preview(),
      before = await counts(),
      original = deps.unitOfWork
    const failing = {
      ...deps,
      unitOfWork: {
        readSnapshot: original.readSnapshot.bind(original),
        writeSnapshot: original.writeSnapshot.bind(original),
        run: <T>(work: Parameters<typeof original.run<T>>[0]) =>
          original.run((tx) =>
            work({
              ...tx,
              audit: {
                ...tx.audit,
                append: async () => {
                  throw new Error('synthetic audit interruption')
                },
              },
            }),
          ),
      },
    }
    failing.idempotency = { ...deps.idempotency!, unitOfWork: failing.unitOfWork }
    routes = createLegacyPlanLedgerRoutes(failing)
    expect(
      (await post('legacyPlanCreate', { ...body, previewFingerprint: a.previewFingerprint }))
        .status,
    ).toBe(500)
    expect(await counts()).toEqual(before)
  })
  it('fresh role/membership checks block new writes and reads; old storage is unchanged', async () => {
    const a = await preview(),
      saved = await post('legacyPlanCreate', { ...body, previewFingerprint: a.previewFingerprint }),
      record = await saved.json()
    expect(saved.status).toBe(201)
    const before = await counts(),
      readRequest = (query = 'dataMode=demo') =>
        new Request(
          'http://localhost' +
            path() +
            '/legacy-plan-projections/' +
            record.projection.id +
            '?' +
            query,
        ),
      params = {
        params: Promise.resolve({
          organizationId: f.scope.organizationId,
          projectionId: record.projection.id,
        }),
      }
    const old = (
      await f.database.client.query(
        'select payload::text,payload_hash from tca_legacy_plan_projections where id=$1',
        [record.projection.id],
      )
    ).rows
    expect((await routes.legacyPlanRead(readRequest('dataMode=customer'), params)).status).toBe(404)
    expect(
      (await routes.legacyPlanRead(readRequest('dataMode=demo&dataMode=demo'), params)).status,
    ).toBe(400)
    await f.database.client.query(
      'update memberships set roles=$1 where organization_id=$2 and user_id=$3',
      [['viewer'], f.scope.organizationId, USER_ID],
    )
    expect(
      (await post('legacyPlanCreate', { ...body, previewFingerprint: a.previewFingerprint }))
        .status,
    ).toBe(403)
    await f.database.client.query(
      'delete from memberships where organization_id=$1 and user_id=$2',
      [f.scope.organizationId, USER_ID],
    )
    expect((await routes.legacyPlanRead(readRequest(), params)).status).toBe(404)
    expect(
      (await post('legacyPlanCreate', { ...body, previewFingerprint: a.previewFingerprint }))
        .status,
    ).toBe(404)
    expect(await counts()).toEqual(before)
    expect(
      (
        await f.database.client.query(
          'select payload::text,payload_hash from tca_legacy_plan_projections where id=$1',
          [record.projection.id],
        )
      ).rows,
    ).toEqual(old)
  })
  it('archival preserves fixed source lookup and writer-off preview while blocking new writes', async () => {
    const a = await preview(),
      saved = await post('legacyPlanCreate', { ...body, previewFingerprint: a.previewFingerprint }),
      record = await saved.json()
    expect(saved.status).toBe(201)
    const before = await counts()
    routes = createLegacyPlanLedgerRoutes({
      ...deps,
      capabilities: enterpriseCapabilities({ tca: false }),
    })
    expect(
      (await post('legacyPlanCreate', { ...body, previewFingerprint: a.previewFingerprint }))
        .status,
    ).toBe(422)
    expect((await post('legacyPlanPreview', body)).status).toBe(200)
    await f.database.client.query(
      "update projects set status='archived',archived_by=$2,archived_at=$3 where id=$1",
      [f.project.id, USER_ID, now],
    )
    const read = await routes.legacyPlanRead(
      new Request(
        'http://localhost' +
          path() +
          '/legacy-plan-projections/' +
          record.projection.id +
          '?dataMode=demo',
      ),
      {
        params: Promise.resolve({
          organizationId: f.scope.organizationId,
          projectionId: record.projection.id,
        }),
      },
    )
    expect(read.status).toBe(200)
    expect(await read.json()).toEqual(record.projection)
    expect(await counts()).toEqual(before)
  })
})
